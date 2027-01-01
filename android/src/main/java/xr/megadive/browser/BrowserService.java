package xr.megadive.browser;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.hardware.display.*;
import android.media.*;
import android.net.Uri;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.view.inputmethod.*;
import android.webkit.*;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.*;

public final class BrowserService extends Service {
    static volatile String launchURL, startError;
    private static final int W=1024, H=512, NOTIFICATION=18;
    private static final String STOP="xr.megadive.browser.STOP";
    private final Handler ui=new Handler(Looper.getMainLooper());
    private HandlerThread captureThread;
    private Handler captureHandler;
    private ImageReader reader;
    private VirtualDisplay display;
    private Presentation presentation;
    private WebView web;
    private FileAccess files;
    private PlatformStore platform;
    private volatile String labId; private volatile byte[] labSource;
    private ServerSocket server;
    private ExecutorService requests;
    private volatile boolean running, captureQueued;
    private volatile long activeUntil;
    private volatile Frame latest;
    private volatile String currentUrl="", currentTitle="", pageError="";
    private volatile boolean loading;
    private String token, origin;
    private long sequence;
    private Bitmap captureBitmap, exactBitmap;
    private static final class Frame {
        final byte[] jpg; final long seq;
        Frame(byte[] jpg,long seq){this.jpg=jpg;this.seq=seq;}
    }
    @Override public IBinder onBind(Intent i){return null;}
    @Override public void onCreate(){
        super.onCreate(); WifiShell.configure(this);launchURL=null; startError=null;
    }
    @Override public int onStartCommand(Intent intent,int flags,int id){
        if(intent!=null && STOP.equals(intent.getAction())) { stopSelf(); return START_NOT_STICKY; }
        if(running) return START_NOT_STICKY;
        try {
            NotificationManager mgr=getSystemService(NotificationManager.class);
            mgr.createNotificationChannel(new NotificationChannel("megadive","MegaDive browser",NotificationManager.IMPORTANCE_LOW));
            PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,BrowserService.class).setAction(STOP),PendingIntent.FLAG_IMMUTABLE);
            PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE);
            Notification n=new Notification.Builder(this,"megadive").setSmallIcon(android.R.drawable.ic_menu_view)
               .setContentTitle("MegaDive browser running").setContentText("Local spatial browser; tap to return to MegaDive")
               .setContentIntent(open).addAction(new Notification.Action.Builder(null,"Stop",stop).build()).setOngoing(true).build();
            startForeground(NOTIFICATION,n);
            running=true; files=new FileAccess(this); platform=new PlatformStore(this); setupDisplay(); setupServer();
        } catch(Throwable e) {
            startError=e.getClass().getSimpleName()+": "+e.getMessage(); stopSelf();
        }
        return START_NOT_STICKY;
    }
    private void setupDisplay() {
        captureThread=new HandlerThread("MegaDive frames"); captureThread.start();
        captureHandler=new Handler(captureThread.getLooper());
        reader=ImageReader.newInstance(W,H,PixelFormat.RGBA_8888,3);
        activeUntil=SystemClock.elapsedRealtime()+15000;
        reader.setOnImageAvailableListener(r -> queueCapture(),captureHandler);
        DisplayManager dm=getSystemService(DisplayManager.class);
        display=dm.createVirtualDisplay("MegaDive browser",W,H,160,reader.getSurface(),
                DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY|DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION);
        if(display==null)throw new IllegalStateException("Virtual display unavailable");
        presentation=new Presentation(this,display.getDisplay(),android.R.style.Theme_Material_NoActionBar);
        Window window=presentation.getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED|WindowManager.LayoutParams.FLAG_FULLSCREEN);
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN|WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING);
        web=new WebView(presentation.getContext());
        web.setLayoutParams(new android.widget.FrameLayout.LayoutParams(-1,-1));
        web.setFocusable(true); web.setFocusableInTouchMode(true);
        WebSettings s=web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false); s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMediaPlaybackRequiresUserGesture(true); s.setUseWideViewPort(true); s.setLoadWithOverviewMode(true);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){
                return req.isForMainFrame() && !validPage(req.getUrl().toString());
            }
            @Override public void onPageStarted(WebView view,String url,Bitmap favicon){
                currentUrl=url; pageError=""; loading=true;
            }
            @Override public void onPageFinished(WebView view,String url){
                currentUrl=url; currentTitle=String.valueOf(view.getTitle()); loading=false;
            }
            @Override public void onReceivedError(WebView view,WebResourceRequest req,WebResourceError error){
                if(req.isForMainFrame()){pageError=String.valueOf(error.getDescription()); loading=false;}
            }
            @Override public void onReceivedSslError(WebView view,SslErrorHandler handler,android.net.http.SslError error){
                handler.cancel(); pageError="TLS certificate rejected"; loading=false;
            }
            @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){
                pageError="Browser renderer stopped. Restart MegaDive."; loading=false;
                stopSelf(); return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onReceivedTitle(WebView view,String title){currentTitle=title;}
            @Override public void onPermissionRequest(PermissionRequest request){request.deny();}
            @Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback cb){cb.invoke(origin,false,false);}
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> cb,FileChooserParams params){cb.onReceiveValue(null);return true;}
        });
        presentation.setContentView(web); presentation.show();
        window.setLayout(WindowManager.LayoutParams.MATCH_PARENT,WindowManager.LayoutParams.MATCH_PARENT);
        window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        web.requestFocus(); web.loadUrl("about:blank");
    }
    private void queueCapture() {
        if(captureQueued || !running)return;
        captureQueued=true;
        captureHandler.postDelayed(() -> {
            captureQueued=false;
            if(!running)return;
            try(Image image=reader.acquireLatestImage()){
                if(image==null)return;
                if(SystemClock.elapsedRealtime()>activeUntil)return;
                Image.Plane plane=image.getPlanes()[0];
                int stride=plane.getRowStride()/plane.getPixelStride();
                if(captureBitmap==null||captureBitmap.getWidth()!=stride){
                    if(captureBitmap!=null)captureBitmap.recycle();
                    captureBitmap=Bitmap.createBitmap(stride,H,Bitmap.Config.ARGB_8888);
                }
                ByteBuffer buffer=plane.getBuffer(); buffer.rewind();
                // Some drivers omit padding after the final row; copy only the real pixel region safely.
                if(buffer.remaining()<captureBitmap.getByteCount()){
                    ByteBuffer padded=ByteBuffer.allocateDirect(captureBitmap.getByteCount());
                    padded.put(buffer);padded.rewind();buffer=padded;
                }
                captureBitmap.copyPixelsFromBuffer(buffer);
                Bitmap output=captureBitmap;
                if(stride!=W){
                    if(exactBitmap==null)exactBitmap=Bitmap.createBitmap(W,H,Bitmap.Config.ARGB_8888);
                    new Canvas(exactBitmap).drawBitmap(captureBitmap,new Rect(0,0,W,H),new Rect(0,0,W,H),null);
                    output=exactBitmap;
                }
                ByteArrayOutputStream stream=new ByteArrayOutputStream();
                output.compress(Bitmap.CompressFormat.JPEG,82,stream);
                latest=new Frame(stream.toByteArray(),++sequence);
            } catch(Exception e){android.util.Log.w("MegaDive","Frame capture",e);}
        },100);
    }
    private void setupServer() throws IOException {
        byte[] secret=new byte[32]; new SecureRandom().nextBytes(secret);
        token=android.util.Base64.encodeToString(secret,android.util.Base64.URL_SAFE|android.util.Base64.NO_WRAP|android.util.Base64.NO_PADDING);
        server=new ServerSocket(0,16,InetAddress.getByName("127.0.0.1"));
        origin="http://127.0.0.1:"+server.getLocalPort();
        requests=new ThreadPoolExecutor(4,4,0,TimeUnit.MILLISECONDS,new ArrayBlockingQueue<Runnable>(16));
        new Thread(() -> {
            while(running) {
                try {
                    Socket socket=server.accept();
                    try { requests.execute(() -> handle(socket)); }
                    catch(RejectedExecutionException e){socket.close();}
                } catch(IOException e){if(running)android.util.Log.w("MegaDive","Listener",e); break;}
            }
        },"MegaDive loopback").start();
        launchURL=origin+"/#md="+token;
    }
    private static String line(InputStream input,int cap)throws IOException{
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        while(out.size()<cap){int n=input.read();if(n<0)return out.size()==0?null:out.toString("US-ASCII");if(n=='\n')return out.toString("US-ASCII").replace("\r","");out.write(n);}
        throw new IOException("Header too large");
    }
    private static boolean validPage(String url) {
        try {
            URI u=new URI(url); String host=u.getHost();
            if(!"https".equalsIgnoreCase(u.getScheme())||host==null||u.getUserInfo()!=null)return false;
            String h=host.toLowerCase(Locale.ROOT);
            return !h.equals("localhost")&&!h.endsWith(".localhost")&&!h.startsWith("127.")&&!h.equals("[::1]")&&!h.equals("0.0.0.0");
        }catch(Exception e){return false;}
    }
    private byte[] state()throws Exception{
        JSONObject o=new JSONObject();
        o.put("ok",true);o.put("url",currentUrl);o.put("title",currentTitle);o.put("loading",loading);o.put("error",pageError);
        o.put("width",W);o.put("height",H);
        return o.toString().getBytes(StandardCharsets.UTF_8);
    }
    private byte[] settings()throws Exception{
        ConnectivityManager cm=getSystemService(ConnectivityManager.class);
        NetworkCapabilities nc=cm.getNetworkCapabilities(cm.getActiveNetwork());
        String network=nc==null?"Offline":nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)?"Wi-Fi":nc.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)?"Cellular":nc.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)?"Ethernet":"Connected";
        WifiManager wifi=(WifiManager)getApplicationContext().getSystemService(WIFI_SERVICE);
        AudioManager audio=getSystemService(AudioManager.class);
        BatteryManager battery=getSystemService(BatteryManager.class);
        JSONObject obj=new JSONObject().put("ok",true).put("network",network).put("wifi",wifi!=null&&wifi.isWifiEnabled())
          .put("validated",nc!=null&&nc.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED))
          .put("battery",battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY))
          .put("volume",audio.getStreamVolume(AudioManager.STREAM_MUSIC)).put("maxVolume",audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC))
          .put("canWriteSettings",Settings.System.canWrite(this))
          .put("brightness",Settings.System.getInt(getContentResolver(),Settings.System.SCREEN_BRIGHTNESS,128))
          .put("brightnessMode",Settings.System.getInt(getContentResolver(),Settings.System.SCREEN_BRIGHTNESS_MODE,Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL))
          .put("screenTimeout",Settings.System.getInt(getContentResolver(),Settings.System.SCREEN_OFF_TIMEOUT,60000)).put("wifiController",WifiShell.available());
        return obj.toString().getBytes(StandardCharsets.UTF_8);
    }
    private static String param(String path,String key){
        int q=path.indexOf('?');if(q<0)return "";
        for(String part:path.substring(q+1).split("&")){String[] p=part.split("=",2);if(p.length==2&&p[0].equals(key)&&p[1].matches("[a-zA-Z0-9-]{0,64}"))return p[1];}
        return "";
    }
    private void handle(Socket socket){
        try(Socket close=socket){
            socket.setSoTimeout(3000);
            InputStream in=new BufferedInputStream(socket.getInputStream()); OutputStream out=new BufferedOutputStream(socket.getOutputStream());
            String start=line(in,2048); if(start==null)return;
            String[] parts=start.split(" "); if(parts.length!=3)return;
            Map<String,String> headers=new HashMap<>(); int bytes=0;
            while(true){String l=line(in,4096);if(l==null||l.isEmpty())break;bytes+=l.length();if(bytes>12000)return;
                int c=l.indexOf(':');if(c>0)headers.put(l.substring(0,c).toLowerCase(Locale.ROOT),l.substring(c+1).trim());}
            if(!("127.0.0.1:"+server.getLocalPort()).equals(headers.get("host"))){reply(out,403,"text/plain",new byte[0],null);return;}
            String method=parts[0], path=parts[1].split("\\?",2)[0];
            if(path.startsWith("/lab/")&&method.equals("GET")){
                String id=labId;byte[] content=labSource;
                if(id==null||content==null||!path.equals("/lab/"+id)){reply(out,404,"text/plain",new byte[0],null);return;}
                // A separate sandboxed document. It never receives the shell capability.
                reply(out,200,"text/html; charset=utf-8",content,"Content-Security-Policy: sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'self' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'\r\nPermissions-Policy: camera=(), microphone=(), geolocation=(), xr-spatial-tracking=(), payment=(), clipboard-read=(), clipboard-write=()\r\n");return;
            }
            if(path.startsWith("/api/")){
                // All requests require a random capability and same-origin browser context. No cross-origin CORS.
                String auth=headers.get("authorization"), requestOrigin=headers.get("origin"), fetchSite=headers.get("sec-fetch-site");
                if(!("Bearer "+token).equals(auth)||(requestOrigin!=null&&!origin.equals(requestOrigin))||
                    (fetchSite!=null&&!fetchSite.equals("same-origin")&&!fetchSite.equals("none"))){
                    reply(out,403,"text/plain",new byte[0],null);return;
                }
                if(path.equals("/api/frame")||path.equals("/api/state")||path.equals("/api/control"))activeUntil=SystemClock.elapsedRealtime()+2500;
                if(path.equals("/api/html-lab")&&method.equals("POST")){
                    try{int len=Integer.parseInt(headers.getOrDefault("content-length","0"));if(len<1||len>500000)throw new IOException("HTML lab limit exceeded");
                        byte[] raw=new byte[len];new DataInputStream(in).readFully(raw);String source=new JSONObject(new String(raw,StandardCharsets.UTF_8)).getString("source");if(source.length()>240000)throw new IOException("HTML too large");
                        String id=java.util.UUID.randomUUID().toString().replace("-","");labSource=source.getBytes(StandardCharsets.UTF_8);labId=id;
                        reply(out,200,"application/json",new JSONObject().put("id",id).toString().getBytes(StandardCharsets.UTF_8),null);
                    }catch(Exception e){reply(out,400,"application/json","{\"error\":\"HTML preview could not be prepared\"}".getBytes(StandardCharsets.UTF_8),null);}
                    return;
                }
                if(Arrays.asList("/api/catalog","/api/asset","/api/import-file","/api/ai").contains(path)){
                    try{
                        byte[] result;String mime="application/json";
                        if(method.equals("GET")&&path.equals("/api/catalog"))result=platform.loadCatalog();
                        else if(method.equals("GET")&&path.equals("/api/asset")){result=platform.getModel(param(parts[1],"id"));mime="application/octet-stream";}
                        else if(method.equals("GET")&&path.equals("/api/import-file")){result=files.importBytes(param(parts[1],"id"));mime="application/octet-stream";}
                        else if(method.equals("POST")&&!path.equals("/api/import-file")){
                            int cap=path.equals("/api/asset")?PlatformStore.MAX_MODEL:path.equals("/api/catalog")?PlatformStore.MAX_CATALOG:180000;
                            int len=Integer.parseInt(headers.getOrDefault("content-length","0"));
                            if(len<1||len>cap)throw new IOException("Request exceeds limit");
                            byte[] body=new byte[len];new DataInputStream(in).readFully(body);
                            if(path.equals("/api/catalog"))result=platform.saveCatalog(body);
                            else if(path.equals("/api/asset"))result=platform.saveModel(body);
                            else result=platform.suggest(new JSONObject(new String(body,StandardCharsets.UTF_8)));
                        }else{reply(out,405,"text/plain",new byte[0],null);return;}
                        reply(out,200,mime,result,null);
                    }catch(Exception e){reply(out,400,"application/json",new JSONObject().put("error",e.getMessage()==null?"Local platform operation failed":e.getMessage()).toString().getBytes(StandardCharsets.UTF_8),null);}
                    return;
                }
                if(path.equals("/api/preferences")){
                    android.content.SharedPreferences prefs=getSharedPreferences("spatial_preferences",MODE_PRIVATE);
                    if(method.equals("GET")){reply(out,200,"application/json",prefs.getString("settings","{}").getBytes(StandardCharsets.UTF_8),null);return;}
                    if(method.equals("POST")){
                        try{
                            int length=Integer.parseInt(headers.getOrDefault("content-length","0"));
                            if(length<1||length>2048)throw new IOException("Invalid preference size.");
                            byte[] body=new byte[length];new DataInputStream(in).readFully(body);
                            JSONObject d=new JSONObject(new String(body,StandardCharsets.UTF_8));
                            String world=d.getString("world"),turn=d.getString("turnMode");double walk=d.getDouble("walkSpeed");int snap=d.getInt("snapDegrees");
                            if(!world.matches("[a-zA-Z0-9_-]{1,64}")||!Arrays.asList("click","rest","snap","smooth").contains(turn)||!(walk==1.8||walk==2.6||walk==3.6)||!(snap==15||snap==30||snap==45))throw new IOException("Invalid preference value.");
                            JSONObject clean=new JSONObject().put("world",world).put("turnMode",turn).put("walkSpeed",walk).put("snapDegrees",snap);
                            if(d.has("gameBindings")){
                                JSONObject map=d.getJSONObject("gameBindings"),bindings=new JSONObject();
                                String[] controls={"leftClick","rightClick","leftTrigger","rightTrigger","leftGrip","leftX","leftY","rightA","rightB","leftRest","rightRest"};
                                if(map.length()!=controls.length)throw new IOException("Invalid controller profile.");
                                for(String control:controls){
                                    Object raw=map.get(control);
                                    if(!(raw instanceof Number))throw new IOException("Invalid controller mapping.");
                                    double val=((Number)raw).doubleValue();int id=(int)val;
                                    if(val!=id||id < -1||id > 15)throw new IOException("Invalid controller binding.");
                                    bindings.put(control,id);
                                }
                                clean.put("gameBindings",bindings);
                            }
                            if(!prefs.edit().putString("settings",clean.toString()).commit())throw new IOException("Could not save preferences.");
                            reply(out,200,"application/json",clean.toString().getBytes(StandardCharsets.UTF_8),null);
                        }catch(Exception e){reply(out,400,"application/json",new JSONObject().put("error","Could not save preferences.").toString().getBytes(StandardCharsets.UTF_8),null);}
                        return;
                    }
                    reply(out,405,"text/plain",new byte[0],null);return;
                }
                if(method.equals("GET")&&path.equals("/api/settings")){reply(out,200,"application/json",settings(),null);return;}
                if(method.equals("GET")&&(path.equals("/api/files")||path.equals("/api/preview"))){
                    try{String id=param(parts[1],"id");String offset=param(parts[1],"offset");byte[] value=path.equals("/api/files")?files.list(id,offset==null||offset.isEmpty()?0:Integer.parseInt(offset)):files.preview(id);reply(out,200,"application/json",value,null);}
                    catch(Exception e){reply(out,400,"application/json",new JSONObject().put("error",e.getMessage()==null?"File unavailable":e.getMessage()).toString().getBytes(StandardCharsets.UTF_8),null);}
                    return;
                }
                if(method.equals("GET")&&path.equals("/api/state")){reply(out,200,"application/json",state(),null);return;}
                if(method.equals("GET")&&path.equals("/api/frame")){
                    Frame frame=latest;
                    String q=parts[1].contains("?")?parts[1].substring(parts[1].indexOf('?')+1):"";
                    if(frame==null||q.equals("after="+frame.seq))reply(out,204,"image/jpeg",new byte[0],null);
                    else reply(out,200,"image/jpeg",frame.jpg,"X-Frame-Seq: "+frame.seq+"\r\n");
                    return;
                }
                if(method.equals("POST")&&(path.equals("/api/files/mutate")||path.equals("/api/wifi"))){
                    try{
                        int length=Integer.parseInt(headers.getOrDefault("content-length","0"));
                        if(length<1||length>(path.equals("/api/files/mutate")?65536:4096))throw new IOException("Invalid request size.");
                        byte[] body=new byte[length];new DataInputStream(in).readFully(body);
                        JSONObject data=new JSONObject(new String(body,StandardCharsets.UTF_8));
                        byte[] result;
                        if(path.equals("/api/files/mutate"))result=files.mutate(data);
                        else {
                            if(!Arrays.asList("radio","scan","results","connect").contains(data.optString("op")))throw new IOException("Unsupported Wi-Fi operation.");
                            result=WifiShell.request(data).toString().getBytes(StandardCharsets.UTF_8);
                        }
                        reply(out,200,"application/json",result,null);
                    }catch(Exception e){reply(out,e instanceof SecurityException?403:400,"application/json",new JSONObject().put("error",e.getMessage()==null?"Operation failed":e.getMessage()).toString().getBytes(StandardCharsets.UTF_8),null);}
                    return;
                }
                if(method.equals("POST")&&path.equals("/api/control")){
                    int length=Integer.parseInt(headers.getOrDefault("content-length","0"));
                    if(length<1||length>4096){reply(out,400,"text/plain",new byte[0],null);return;}
                    byte[] body=new byte[length];new DataInputStream(in).readFully(body);
                    JSONObject data=new JSONObject(new String(body,StandardCharsets.UTF_8));
                    if(!validCommand(data)){reply(out,400,"text/plain","Invalid command".getBytes(StandardCharsets.UTF_8),null);return;}
                    String op=data.optString("op");
                    if(isDeviceCommand(op)){
                        // Device commands run synchronously: acknowledge only after the actual API returns.
                        try{
                            if(!"volume".equals(op)&&!Settings.System.canWrite(this))throw new SecurityException("Grant display controls in MegaDive setup.");
                            applyDeviceCommand(data);reply(out,200,"application/json",settings(),null);
                        }catch(Exception e){
                            reply(out,e instanceof SecurityException?403:400,"application/json",new JSONObject().put("error",e.getMessage()==null?"Device rejected setting":e.getMessage()).toString().getBytes(StandardCharsets.UTF_8),null);
                        }
                        return;
                    }
                    ui.post(() -> control(data));reply(out,202,"text/plain",new byte[0],null);return;
                }
                reply(out,404,"text/plain",new byte[0],null);return;
            }
            if(!method.equals("GET")){reply(out,405,"text/plain",new byte[0],null);return;}
            String asset=path.equals("/")?"index.html":path.substring(1);
            if(!Arrays.asList("index.html","world.js","style.css","manifest.webmanifest","spatial-runtime.js","spatial-controls.js","world-layout.js","three.module.min.js","three.core.min.js","three.LICENSE.txt","platform-core.js","asset-library.js","world-objects.js","physical-world.js","rapier.mjs","rapier.LICENSE.txt","GLTFLoader.js","BufferGeometryUtils.js","creator-ui.js","activity-core.js","activity-ui.js","radial-menu.js","activity-sessions.js","arcade-circuit.js","media-screen.js","activity-modules.js","isolated-runtime.js","input-router.js","retro-activity.js","local-library.js","media-catalog.js","media-store.js","media-shelf.js","phone-media.js","library-client.js","emulator-cache.js","zip-roms.js","rom-upload.js","lounge.js","radio-activity.js","radio-catalog.js","radio-player.js","radio-view.js","retro-frame.html","soundcloud-activity.js","soundcloud-widget.js","github-stars.activity.json","html-preview.js").contains(asset)){
                reply(out,404,"text/plain",new byte[0],null);return;
            }
            String type=asset.endsWith(".html")?"text/html; charset=utf-8":(asset.endsWith(".js")||asset.endsWith(".mjs"))?"application/javascript; charset=utf-8":asset.endsWith(".css")?"text/css; charset=utf-8":"application/manifest+json";
            try(InputStream data=getAssets().open(asset)){
                ByteArrayOutputStream buffer=new ByteArrayOutputStream();byte[] b=new byte[8192];int n;while((n=data.read(b))>=0)buffer.write(b,0,n);
                if(asset.equals("retro-frame.html")){
                    // Child-only CSP, matching the frame's explicit meta policy. The
                    // opaque sandbox can neither read the parent nor use the local API.
                    String vendor="https://cdn.emulatorjs.org";
                    String child="Content-Security-Policy: sandbox allow-scripts; frame-ancestors 'self'; default-src 'none'; script-src 'sha256-ChV9dp2xsIOHxqJNuQSjE9bD+clK06s+CxQ9mvhG5mU=' "+vendor+" blob: 'wasm-unsafe-eval' 'unsafe-eval'"+"; style-src 'unsafe-inline' "+vendor+"; connect-src "+vendor+" blob:; img-src data: blob: "+vendor+"; worker-src blob:; media-src blob:; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'\r\nPermissions-Policy: camera=(), microphone=(), geolocation=(), xr-spatial-tracking=(), payment=(), clipboard-read=(), clipboard-write=()\r\n";
                    reply(out,200,type,buffer.toByteArray(),child);return;
                }
                reply(out,200,type,buffer.toByteArray(),(asset.equals("three.module.min.js")||asset.equals("three.core.min.js")?"Access-Control-Allow-Origin: *\r\n":"")+"Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' https:; media-src 'self' https: blob:; frame-ancestors 'none'; object-src 'none'; frame-src 'self' blob: https://w.soundcloud.com; base-uri 'none'\r\n");
            }
        }catch(Exception e){android.util.Log.d("MegaDive","Local HTTP request ended",e);}
    }
    private static void reply(OutputStream out,int status,String type,byte[] data,String extra)throws IOException{
        String reason=status==200?"OK":status==202?"Accepted":status==204?"No Content":status==403?"Forbidden":status==404?"Not Found":status==405?"Method Not Allowed":"Bad Request";
        String h="HTTP/1.1 "+status+" "+reason+"\r\nContent-Type: "+type+"\r\nContent-Length: "+data.length+"\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\n"+(extra==null?"":extra)+"\r\n";
        out.write(h.getBytes(StandardCharsets.US_ASCII));out.write(data);out.flush();
    }
    private boolean validCommand(JSONObject d){
        String op=d.optString("op");
        switch(op){
            case "navigate":return d.optString("url").length()<=2048&&validPage(d.optString("url"));
            case "tap":return within(d.optDouble("x"))&&within(d.optDouble("y"));
            case "scroll":return Math.abs(d.optInt("dy",99999))<=600&&within(d.optDouble("x",.5))&&within(d.optDouble("y",.5));
            case "text":return d.optString("text").length()<=128;
            case "volume":return d.optInt("step",0)==1||d.optInt("step",0)==-1;
            case "brightness":return d.optInt("step",0)==1||d.optInt("step",0)==-1;
            case "brightnessMode":return d.optInt("mode",-1)==0||d.optInt("mode",-1)==1;
            case "timeout":int ms=d.optInt("ms",-1);return ms==30000||ms==60000||ms==120000;
            case "back":case "forward":case "reload":case "enter":case "delete":case "clear":return true;
            default:return false;
        }
    }
    private static boolean isDeviceCommand(String op){
        return "volume".equals(op)||"brightness".equals(op)||"brightnessMode".equals(op)||"timeout".equals(op);
    }
    private synchronized void applyDeviceCommand(JSONObject d)throws Exception{
        String op=d.optString("op");ContentResolver cr=getContentResolver();
        if("volume".equals(op)){
            getSystemService(AudioManager.class).adjustStreamVolume(AudioManager.STREAM_MUSIC,d.optInt("step")>0?AudioManager.ADJUST_RAISE:AudioManager.ADJUST_LOWER,0);return;
        }
        // Recheck after acquiring the mutation lock; Android also enforces the special permission.
        if(!Settings.System.canWrite(this))throw new SecurityException("Grant display controls in MegaDive setup.");
        String key;int value;
        switch(op){
            case "brightness":
                if(Settings.System.getInt(cr,Settings.System.SCREEN_BRIGHTNESS_MODE,0)!=0)throw new IOException("Choose Manual brightness first.");
                key=Settings.System.SCREEN_BRIGHTNESS;
                value=Math.max(20,Math.min(255,Settings.System.getInt(cr,key,128)+d.optInt("step")*16));break;
            case "brightnessMode":key=Settings.System.SCREEN_BRIGHTNESS_MODE;value=d.optInt("mode");break;
            case "timeout":key=Settings.System.SCREEN_OFF_TIMEOUT;value=d.optInt("ms");break;
            default:throw new IOException("Unsupported device command.");
        }
        if(!Settings.System.putInt(cr,key,value))throw new IOException("Android declined this setting.");
    }
    private static boolean within(double n){return Double.isFinite(n)&&n>=0&&n<=1;}
    private void control(JSONObject d){
        if(web==null||!running)return;
        try{
            switch(d.optString("op")){
                case "navigate":web.loadUrl(d.optString("url"));break;
                case "clear":web.stopLoading();web.loadUrl("about:blank");break;
                case "back":if(web.canGoBack())web.goBack();break;
                case "forward":if(web.canGoForward())web.goForward();break;
                case "reload":web.reload();break;
                case "tap":tap(d.optDouble("x"),d.optDouble("y"));break;
                case "scroll":scroll(d.optDouble("x",.5),d.optDouble("y",.5),d.optInt("dy"));break;
                case "text":input(d.optString("text"));break;
                case "delete":key(KeyEvent.KEYCODE_DEL);break;
                case "enter":key(KeyEvent.KEYCODE_ENTER);break;
            }
        }catch(Exception e){pageError="Input failed: "+e.getMessage();}
    }
    private void tap(double x,double y){
        web.requestFocusFromTouch();
        float px=(float)(x*(web.getWidth()-1)),py=(float)(y*(web.getHeight()-1));
        long now=SystemClock.uptimeMillis();
        MotionEvent down=MotionEvent.obtain(now,now,MotionEvent.ACTION_DOWN,px,py,0);down.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        MotionEvent up=MotionEvent.obtain(now,now+24,MotionEvent.ACTION_UP,px,py,0);up.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        web.dispatchTouchEvent(down);web.dispatchTouchEvent(up);down.recycle();up.recycle();
    }
    private void scroll(double x,double y,int dy){
        MotionEvent.PointerProperties prop=new MotionEvent.PointerProperties();prop.id=0;prop.toolType=MotionEvent.TOOL_TYPE_MOUSE;
        MotionEvent.PointerCoords coord=new MotionEvent.PointerCoords();
        coord.x=(float)(x*(web.getWidth()-1));coord.y=(float)(y*(web.getHeight()-1));
        coord.setAxisValue(MotionEvent.AXIS_VSCROLL,-dy/60f);
        long now=SystemClock.uptimeMillis();
        MotionEvent event=MotionEvent.obtain(now,now,MotionEvent.ACTION_SCROLL,1,new MotionEvent.PointerProperties[]{prop},
           new MotionEvent.PointerCoords[]{coord},0,0,1,1,0,0,InputDevice.SOURCE_MOUSE,0);
        if(!web.dispatchGenericMotionEvent(event))web.scrollBy(0,dy);event.recycle();
    }
    private void input(String text){
        InputConnection connection=web.onCreateInputConnection(new EditorInfo());
        if(connection!=null && connection.commitText(text,1))return;
        KeyEvent[] events=KeyCharacterMap.load(KeyCharacterMap.VIRTUAL_KEYBOARD).getEvents(text.toCharArray());
        if(events!=null)for(KeyEvent event:events)web.dispatchKeyEvent(event);
    }
    private void key(int code){
        long now=SystemClock.uptimeMillis();
        web.dispatchKeyEvent(new KeyEvent(now,now,KeyEvent.ACTION_DOWN,code,0));
        web.dispatchKeyEvent(new KeyEvent(now,now+20,KeyEvent.ACTION_UP,code,0));
    }
    @Override public void onDestroy(){
        running=false;launchURL=null;
        if(server!=null)try{server.close();}catch(IOException ignored){}
        if(requests!=null)requests.shutdownNow();
        if(reader!=null)reader.setOnImageAvailableListener(null,null);
        if(web!=null){try{web.stopLoading();if(web.getParent() instanceof android.view.ViewGroup)((android.view.ViewGroup)web.getParent()).removeView(web);web.destroy();}catch(Exception ignored){}web=null;}
        if(presentation!=null)presentation.dismiss();
        if(display!=null)display.release();
        if(captureHandler!=null){captureHandler.post(() -> {if(reader!=null)reader.close();if(captureBitmap!=null)captureBitmap.recycle();if(exactBitmap!=null)exactBitmap.recycle();});}
        if(captureThread!=null)captureThread.quitSafely();
        latest=null;stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();
    }
}
