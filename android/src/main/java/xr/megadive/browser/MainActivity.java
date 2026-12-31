package xr.megadive.browser;

import android.app.Activity;
import android.Manifest;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.content.ClipData;
import android.content.UriPermission;
import android.provider.Settings;
import android.os.Build;
import android.widget.ScrollView;
import android.app.AlertDialog;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.graphics.Color;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.view.Gravity;

public final class MainActivity extends Activity {
    private final Handler ui = new Handler(Looper.getMainLooper());
    private TextView status, grants, setupTitle, permissionStatus, noticeStatus, wifiStatus;
    private static final int PICK_FOLDER=70, PICK_FILES=71, NOTIFY=72;
    private Button start;
    private boolean opening;
    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);WifiShell.configure(this);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL); root.setGravity(Gravity.CENTER);
        int p = (int)(24 * getResources().getDisplayMetrics().density);
        root.setPadding(p,p,p,p); root.setBackgroundColor(Color.rgb(16,45,58));
        TextView title = new TextView(this); title.setText("MegaDive 0.7"); title.setTextColor(0xFFA9EFE0); title.setTextSize(34);
        root.addView(title);
        TextView description = new TextView(this);
        description.setText("Your 3D world, spatial browser, files and device controls. Set your permissions before entering Homeworld.");
        description.setTextColor(Color.WHITE); description.setTextSize(16); description.setPadding(0,p,0,p);
        root.addView(description);
        status = new TextView(this); status.setTextColor(0xFFD1E6E8); status.setTextSize(14);
        root.addView(status);
        setupTitle = new TextView(this);setupTitle.setTextColor(0xFFA9EFE0);setupTitle.setTextSize(24);setupTitle.setPadding(0,p,0,0);root.addView(setupTitle);
        TextView setupInfo = new TextView(this);setupInfo.setText("Choose what MegaDive may access. Everything is optional; you can finish with limited access or return here anytime.");
        setupInfo.setTextColor(Color.WHITE);setupInfo.setTextSize(15);root.addView(setupInfo);
        noticeStatus=new TextView(this);noticeStatus.setTextColor(Color.WHITE);root.addView(noticeStatus);
        addButton(root,"Allow renderer notification",()->{
            if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFY);
            else {
                try{startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()));}
                catch(Exception e){openSetting(Settings.ACTION_SETTINGS,Settings.ACTION_SETTINGS);}
            }
        });
        permissionStatus=new TextView(this);permissionStatus.setTextColor(Color.WHITE);root.addView(permissionStatus);
        addButton(root,"Allow brightness & screen timeout",()->{
            try{startActivity(new Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS,Uri.parse("package:"+getPackageName())));}
            catch(Exception e){status.setText("System settings permission screen unavailable.");}
        });
        TextView files=new TextView(this);files.setText("Files & storage");files.setTextColor(0xFFA9EFE0);files.setTextSize(22);files.setPadding(0,p,0,0);root.addView(files);
        grants=new TextView(this);grants.setTextColor(Color.WHITE);root.addView(grants);
        addButton(root,"Choose a folder (read/write)",()->pick(true));
        addButton(root,"Choose files (read/write if supported)",()->pick(false));
        addButton(root,"Remove file access",()->new AlertDialog.Builder(this).setTitle("Remove MegaDive's file access?")
            .setMessage("This revokes MegaDive's grants. Your files are not deleted.").setNegativeButton("Cancel",null).setPositiveButton("Remove access",(d,w)->{
                for(UriPermission permission:getContentResolver().getPersistedUriPermissions()){
                    try{getContentResolver().releasePersistableUriPermission(permission.getUri(),(permission.isReadPermission()?Intent.FLAG_GRANT_READ_URI_PERMISSION:0)|(permission.isWritePermission()?Intent.FLAG_GRANT_WRITE_URI_PERMISSION:0));}catch(Exception ignored){}
                }refreshStatus();
            }).show());
        TextView wifiHeading=new TextView(this);wifiHeading.setText("Optional direct Wi-Fi control");wifiHeading.setTextColor(0xFFA9EFE0);wifiHeading.setTextSize(22);wifiHeading.setPadding(0,p,0,0);root.addView(wifiHeading);
        wifiStatus=new TextView(this);wifiStatus.setTextColor(Color.WHITE);wifiStatus.setText("Check controller status or copy the ADB setup command. Required only for direct Wi-Fi changes; restart controller after reboot.");root.addView(wifiStatus);
        addButton(root,"Copy ADB controller start command",()->{
            String cmd="adb shell 'APK=$(pm path "+getPackageName()+" | sed -n \"s/^package://p\" | head -n 1); CLASSPATH=\"$APK\" nohup app_process /system/bin xr.megadive.browser.WifiShell "+android.os.Process.myUid()+" "+WifiShell.configure(this)+" >/dev/null 2>&1 </dev/null &'";
            android.content.ClipboardManager cb=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);ClipData clip=ClipData.newPlainText("MegaDive Wi-Fi controller",cmd);if(Build.VERSION.SDK_INT>=33){android.os.PersistableBundle extras=new android.os.PersistableBundle();extras.putBoolean(android.content.ClipDescription.EXTRA_IS_SENSITIVE,true);clip.getDescription().setExtras(extras);}cb.setPrimaryClip(clip);wifiStatus.setText("Private setup command copied. Run on your authorized ADB host, then check status.");
        });
        addButton(root,"Check Wi-Fi controller",()->new Thread(()->{boolean ready=WifiShell.available();ui.post(()->wifiStatus.setText(ready?"Wi-Fi controller connected":"Wi-Fi controller not connected"));}).start());
        addButton(root,"Stop Wi-Fi controller",()->new Thread(()->{try{WifiShell.request(new org.json.JSONObject().put("op","stop"));ui.post(()->wifiStatus.setText("Wi-Fi controller stopped"));}catch(Exception e){ui.post(()->wifiStatus.setText("Wi-Fi controller unavailable"));}}).start());
        start = new Button(this);start.setOnClickListener(v -> {
            getPreferences(MODE_PRIVATE).edit().putBoolean("setupComplete",true).apply();
            refreshStatus();launch();
        });root.addView(start);
        addButton(root,"Stop browser renderer",()->{
            opening=false;ui.removeCallbacksAndMessages(null);
            stopService(new Intent(this,BrowserService.class));status.setText("Renderer stopped");start.setEnabled(true);
        });
        TextView settings=new TextView(this);settings.setText("Device settings");settings.setTextColor(0xFFA9EFE0);settings.setTextSize(22);settings.setPadding(0,p,0,0);root.addView(settings);
        addButton(root,"Internet / Wi-Fi",()->openSetting(Build.VERSION.SDK_INT>=29?Settings.Panel.ACTION_INTERNET_CONNECTIVITY:Settings.ACTION_WIFI_SETTINGS,Settings.ACTION_WIFI_SETTINGS));
        addButton(root,"Bluetooth",()->openSetting(Settings.ACTION_BLUETOOTH_SETTINGS,Settings.ACTION_SETTINGS));
        addButton(root,"Display",()->openSetting(Settings.ACTION_DISPLAY_SETTINGS,Settings.ACTION_SETTINGS));
        addButton(root,"All Android settings",()->openSetting(Settings.ACTION_SETTINGS,Settings.ACTION_SETTINGS));
        ScrollView scroll=new ScrollView(this);scroll.addView(root);setContentView(scroll);refreshStatus();
    }
    @Override protected void onResume() { super.onResume(); refreshStatus(); }
    private void addButton(LinearLayout root,String label,Runnable action){Button b=new Button(this);b.setText(label);b.setOnClickListener(v->action.run());root.addView(b);}
    private void openSetting(String action,String fallback){
        try{startActivity(new Intent(action));}catch(Exception e){try{startActivity(new Intent(fallback));}catch(Exception x){status.setText("Settings unavailable on this device.");}}
    }
    private void pick(boolean tree){
        Intent i=new Intent(tree?Intent.ACTION_OPEN_DOCUMENT_TREE:Intent.ACTION_OPEN_DOCUMENT);
        if(!tree){i.setType("*/*");i.addCategory(Intent.CATEGORY_OPENABLE);i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);}
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        if(tree)i.addFlags(Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        try{startActivityForResult(i,tree?PICK_FOLDER:PICK_FILES);}catch(Exception e){status.setText("Android picker unavailable. "+e.getMessage());}
    }
    private void grant(Uri uri,int flags){
        if(uri==null||!"content".equals(uri.getScheme()))return;
        try{getContentResolver().takePersistableUriPermission(uri,flags&(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION));}
        catch(Exception e){status.setText("Could not retain access. Choose an Android document provider.");}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if((request!=PICK_FOLDER&&request!=PICK_FILES)||result!=RESULT_OK||data==null)return;
        grant(data.getData(),data.getFlags());ClipData clip=data.getClipData();if(clip!=null)for(int j=0;j<clip.getItemCount();j++)grant(clip.getItemAt(j).getUri(),data.getFlags());
        refreshStatus();
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){
        super.onRequestPermissionsResult(request,permissions,results);refreshStatus();
    }
    private void refreshStatus() {
        boolean setupComplete=getPreferences(MODE_PRIVATE).getBoolean("setupComplete",false);
        if(setupTitle!=null)setupTitle.setText(setupComplete?"Permissions & access":"First-run setup");
        if(start!=null)start.setText(setupComplete?"Launch Homeworld":"Finish setup & launch Homeworld");
        if(noticeStatus!=null)noticeStatus.setText("Renderer notification: "+(Build.VERSION.SDK_INT<33||checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED?"Allowed":"Not granted")+" · Stop or reopen from notification");
        if(permissionStatus!=null)permissionStatus.setText("Display controls: "+(Settings.System.canWrite(this)?"Allowed":"Not granted")+" · System brightness and screen timeout");

        if(grants!=null){int writable=0;for(UriPermission p:getContentResolver().getPersistedUriPermissions())if(p.isWritePermission())writable++;grants.setText(getContentResolver().getPersistedUriPermissions().size()+" granted folders / files · "+writable+" writable");}
        if(status!=null && !opening) status.setText(BrowserService.launchURL!=null?"Local renderer ready":"Local renderer not running");
    }
    private void launch() {
        if(opening) return;
        opening=true; if(BrowserService.launchURL==null)BrowserService.startError=null; start.setEnabled(false); status.setText("Starting Chromium WebView…");
        try { startForegroundService(new Intent(this,BrowserService.class)); }
        catch(Exception e) { fail(e.getMessage()); return; }
        waitForRenderer(0);
    }
    private void waitForRenderer(int attempt) {
        if(!opening || isFinishing()) return;
        String url=BrowserService.launchURL;
        if(url!=null) {
            try {
                Intent intent=new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                startActivity(intent);
                opening=false; start.setEnabled(true); status.setText("Homeworld opened. Renderer stays active.");
            } catch(Exception e) { fail("No suitable device browser: "+e.getMessage()); }
        } else if(BrowserService.startError!=null) fail(BrowserService.startError);
        else if(attempt>=80) fail("Renderer startup timed out.");
        else ui.postDelayed(() -> waitForRenderer(attempt+1),250);
    }
    private void fail(String detail) {
        opening=false; start.setEnabled(true); status.setText("Startup failed: "+detail);
    }
    @Override protected void onDestroy() { ui.removeCallbacksAndMessages(null); super.onDestroy(); }
}
