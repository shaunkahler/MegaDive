package xr.megadive.browser;
import java.util.*;
import org.json.*;
public final class WifiShellTest {
    static void check(boolean b,String message){if(!b)throw new AssertionError(message);}
    static void invalid(JSONObject obj)throws Exception{
        try{WifiShell.arguments(obj);}catch(java.io.IOException e){return;}throw new AssertionError("Invalid command accepted");
    }
    public static void main(String[] args)throws Exception{
        check(WifiShell.arguments(new JSONObject().put("op","radio").put("enabled",true)).equals(Arrays.asList("/system/bin/cmd","wifi","set-wifi-enabled","enabled")),"radio args");
        check(WifiShell.arguments(new JSONObject().put("op","scan")).equals(Arrays.asList("/system/bin/cmd","wifi","start-scan")),"scan args");
        check(WifiShell.arguments(new JSONObject().put("op","connect").put("ssid","Cafe ; echo test").put("security","wpa2").put("password","password")).equals(Arrays.asList("/system/bin/cmd","wifi","connect-network","Cafe ; echo test","wpa2","password")),"arguments passed without shell interpolation");
        invalid(new JSONObject().put("op","shell").put("command","anything"));
        invalid(new JSONObject().put("op","radio").put("enabled","true"));
        invalid(new JSONObject().put("op","connect").put("ssid","Cafe").put("security","enterprise").put("password","password"));
        invalid(new JSONObject().put("op","connect").put("ssid","Cafe").put("security","wpa2").put("password","short"));
        invalid(new JSONObject().put("op","connect").put("ssid","-option").put("security","open"));
        JSONArray networks=WifiShell.parseResults("BSSID Frequency RSSI Age(sec) SSID Flags\n"
            +"aa:bb:cc:dd:ee:01 2412 -44 0.10 Lab Wi-Fi [WPA2-PSK-CCMP][ESS]\n"
            +"aa:bb:cc:dd:ee:02 2412 -60 0.20 Lab Wi-Fi [WPA2-PSK-CCMP][ESS]\n"
            +"aa:bb:cc:dd:ee:03 5200 -64 0.20 Office [WPA2-EAP-CCMP][ESS]\n"
            +"aa:bb:cc:dd:ee:04 2412 -72 0.25 Cafe [ESS]\n"
            +"aa:bb:cc:dd:ee:05 5200 -49 0.30 Secure [RSN-SAE-CCMP][ESS]\n");
        check(networks.length()==4,"deduplication");
        check(networks.getJSONObject(0).getString("ssid").equals("Lab Wi-Fi"),"SSID with spaces");
        check(networks.getJSONObject(0).getString("security").equals("wpa2"),"WPA2");
        check(networks.getJSONObject(1).getString("security").equals("unsupported"),"enterprise unsupported");
        check(networks.getJSONObject(2).getString("security").equals("open"),"open");
        check(networks.getJSONObject(3).getString("security").equals("wpa3"),"WPA3");
        System.out.println("PASS: Wi-Fi shell command validation, literal argument passing and scan-result parser");
    }
}
