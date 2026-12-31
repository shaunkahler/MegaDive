package xr.megadive.browser;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.LocalServerSocket;
import android.net.LocalSocket;
import android.net.LocalSocketAddress;
import android.os.Process;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.*;

/** Optional developer-mode Wi-Fi controller. No network listener, root, or arbitrary command execution. */
public final class WifiShell {
    private static final int SHELL_UID=2000, MAX_RESPONSE=65535;
    private static final Pattern ROW=Pattern.compile("^\\s*([0-9a-fA-F:]{17})\\s+(\\d+)\\s+(-?\\d+)\\s+\\S+\\s+(.*?)\\s+(\\[.*\\])\\s*$");
    private static volatile String pairingToken;
    static synchronized String configure(Context context){
        if(pairingToken==null){
            SharedPreferences p=context.getSharedPreferences("wifiController",Context.MODE_PRIVATE);
            String secret=p.getString("token","");
            if(!secret.matches("[0-9a-f]{64}")){
                byte[] bytes=new byte[32];new SecureRandom().nextBytes(bytes);StringBuilder b=new StringBuilder();
                for(byte v:bytes)b.append(String.format(Locale.ROOT,"%02x",v&255));secret=b.toString();
                p.edit().putString("token",secret).commit();
            }
            pairingToken=secret;
        }
        return pairingToken;
    }
    private static String name(int uid){return "xr.megadive.wifi."+uid;}
    static JSONObject request(JSONObject command)throws Exception{
        try(LocalSocket socket=new LocalSocket()){
            socket.connect(new LocalSocketAddress(name(Process.myUid()),LocalSocketAddress.Namespace.ABSTRACT));
            socket.setSoTimeout("ping".equals(command.optString("op"))?1000:12500);
            if(socket.getPeerCredentials().getUid()!=SHELL_UID)throw new SecurityException("Wi-Fi controller has wrong identity.");
            DataOutputStream out=new DataOutputStream(socket.getOutputStream());if(pairingToken==null)throw new IOException("Controller unconfigured.");out.writeUTF(pairingToken);out.writeUTF(command.toString());out.flush();
            JSONObject response=new JSONObject(new DataInputStream(socket.getInputStream()).readUTF());
            if(!response.optBoolean("ok"))throw new IOException(response.optString("error","Wi-Fi request declined"));
            return response;
        }catch(SecurityException e){throw e;}catch(IOException e){throw new IOException("Wi-Fi controller unavailable or request failed: "+e.getMessage());}
    }
    static boolean available(){
        try{return request(new JSONObject().put("op","ping")).optBoolean("ok");}catch(Exception e){return false;}
    }
    // The user starts this entry point explicitly using adb shell. Binder/socket peer identities
    // are checked on both sides; no other application UID can invoke commands.
    public static void main(String[] args)throws Exception{
        if(Process.myUid()!=SHELL_UID||args.length!=2||!args[1].matches("[0-9a-f]{64}"))throw new SecurityException("Start as adb shell with the MegaDive app UID.");
        String secret=args[1];int appUid=Integer.parseInt(args[0]);if(appUid<10000)throw new SecurityException("Expected application UID.");
        try(LocalServerSocket server=new LocalServerSocket(name(appUid))){
            while(true){
                try(LocalSocket client=server.accept()){
                    if(client.getPeerCredentials().getUid()!=appUid)continue;
                    client.setSoTimeout(2500);
                    DataInputStream in=new DataInputStream(client.getInputStream());
                    DataOutputStream out=new DataOutputStream(client.getOutputStream());
                    if(!MessageDigest.isEqual(in.readUTF().getBytes(StandardCharsets.US_ASCII),secret.getBytes(StandardCharsets.US_ASCII)))continue;
                    JSONObject response;
                    boolean stop=false;
                    try{
                        JSONObject command=new JSONObject(in.readUTF());stop="stop".equals(command.optString("op"));
                        response=execute(command);
                    }catch(Exception e){response=new JSONObject().put("ok",false).put("error","Wi-Fi command failed or is unsupported on this device.");}
                    out.writeUTF(response.toString());out.flush();
                    if(stop&&response.optBoolean("ok"))return;
                }catch(IOException ignored){}
            }
        }
    }
    static List<String> arguments(JSONObject d)throws Exception{
        List<String> a=new ArrayList<>(Arrays.asList("/system/bin/cmd","wifi"));
        switch(d.optString("op")){
            case "radio":
                if(!(d.opt("enabled") instanceof Boolean))throw new IOException("Invalid radio state");
                a.add("set-wifi-enabled");a.add(d.getBoolean("enabled")?"enabled":"disabled");break;
            case "scan":a.add("start-scan");break;
            case "results":a.add("list-scan-results");break;
            case "connect":
                String ssid=d.getString("ssid"),security=d.getString("security"),pass=d.optString("password","");
                if(ssid.isEmpty()||ssid.getBytes(StandardCharsets.UTF_8).length>32||ssid.matches("(?s).*[\\p{Cntrl}].*")||ssid.startsWith("-"))throw new IOException("Invalid SSID");
                if(!Arrays.asList("open","owe","wpa2","wpa3").contains(security))throw new IOException("Unsupported security");
                boolean protectedNet=security.equals("wpa2")||security.equals("wpa3");
                if(protectedNet&&(pass.length()<8||pass.length()>63||pass.matches("(?s).*[\\p{Cntrl}].*")))throw new IOException("Invalid password");
                if(!protectedNet&&!pass.isEmpty())throw new IOException("Unexpected password");
                a.add("connect-network");a.add(ssid);a.add(security);if(protectedNet)a.add(pass);break;
            default:throw new IOException("Unsupported Wi-Fi operation");
        }
        return a;
    }
    private static JSONObject execute(JSONObject d)throws Exception{
        String op=d.getString("op");
        if(op.equals("ping")||op.equals("stop"))return new JSONObject().put("ok",true);
        List<String> a=arguments(d);
        java.lang.Process child=new ProcessBuilder(a).redirectErrorStream(true).start();
        FutureTask<String> reader=new FutureTask<>(()->{
            try(InputStream in=child.getInputStream();ByteArrayOutputStream b=new ByteArrayOutputStream()){
                byte[] buf=new byte[4096];int n;while((n=in.read(buf))!=-1){if(b.size()+n>MAX_RESPONSE)throw new IOException("Too much output");b.write(buf,0,n);}
                return new String(b.toByteArray(),StandardCharsets.UTF_8);
            }
        });
        Thread t=new Thread(reader,"wifi-output");t.setDaemon(true);t.start();
        try{
            if(!child.waitFor(9,TimeUnit.SECONDS)){child.destroyForcibly();throw new IOException("Wi-Fi command timed out");}
            String result=reader.get(1,TimeUnit.SECONDS);
            // Never return command output for connection (could contain SSID/password).
            String lower=result.toLowerCase(Locale.ROOT);
            if(child.exitValue()!=0||lower.contains("securityexception")||lower.contains("unknown command")||lower.contains("failed")||lower.contains("permission denial"))throw new IOException("Wi-Fi command declined");
            JSONObject response=new JSONObject().put("ok",true);
            if(op.equals("results"))response.put("networks",parseResults(result));
            return response;
        }finally{if(child.isAlive())child.destroyForcibly();reader.cancel(true);}
    }
    static JSONArray parseResults(String output)throws JSONException{
        JSONArray result=new JSONArray();Set<String> seen=new HashSet<>();
        for(String line:output.split("\\r?\\n")){
            Matcher m=ROW.matcher(line);if(!m.matches())continue;
            String ssid=m.group(4).trim(),flags=m.group(5).toUpperCase(Locale.ROOT);
            if(ssid.isEmpty()||ssid.getBytes(StandardCharsets.UTF_8).length>32||ssid.equals("<unknown ssid>")||ssid.startsWith("-"))continue;
            String security=flags.contains("EAP")||flags.contains("WEP")?"unsupported":flags.contains("PSK")?"wpa2":flags.contains("SAE")?"wpa3":flags.contains("OWE")?"owe":flags.contains("WPA")||flags.contains("RSN")?"unsupported":"open";
            if(!seen.add(ssid+"\n"+security))continue;
            result.put(new JSONObject().put("ssid",ssid).put("security",security).put("rssi",Integer.parseInt(m.group(3))));
            if(result.length()>=40)break;
        }
        return result;
    }
}
