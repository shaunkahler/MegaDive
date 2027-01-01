package xr.megadive.browser;

import android.content.*;
import android.database.Cursor;
import android.graphics.*;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.util.Base64;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Storage Access Framework. Only persisted, user-selected grants and provider capabilities are used. */
final class FileAccess {
    private final ContentResolver resolver;
    private final Map<String,Entry> entries=new LinkedHashMap<>();
    private final Map<String,String> keys=new HashMap<>();
    private static final String[] COLS={Document.COLUMN_DOCUMENT_ID,Document.COLUMN_DISPLAY_NAME,Document.COLUMN_MIME_TYPE,Document.COLUMN_SIZE,Document.COLUMN_FLAGS};
    private static final int MAX_CHILDREN=500, MAX_ENTRIES=24000;
    private static final class Entry {
        final String id,parent,name,mime; final Uri grant,uri; final long size; final int flags;
        Entry(String id,String parent,String name,String mime,Uri grant,Uri uri,long size,int flags){
            this.id=id;this.parent=parent;this.name=name;this.mime=mime;this.grant=grant;this.uri=uri;this.size=size;this.flags=flags;
        }
        boolean dir(){return Document.MIME_TYPE_DIR.equals(mime);}
        JSONObject json(boolean write)throws JSONException{return new JSONObject().put("id",id).put("name",name).put("mime",mime).put("directory",dir()).put("size",size)
            .put("canCreate",write&&dir()&&(flags&Document.FLAG_DIR_SUPPORTS_CREATE)!=0)
            .put("canRename",write&&!parent.isEmpty()&&(flags&Document.FLAG_SUPPORTS_RENAME)!=0)
            .put("canDelete",write&&!dir()&&!parent.isEmpty()&&(flags&Document.FLAG_SUPPORTS_DELETE)!=0).put("canEdit",write&&!dir()&&(flags&Document.FLAG_SUPPORTS_WRITE)!=0); }
    }
    FileAccess(Context c){resolver=c.getContentResolver();}
    private boolean granted(Uri root){
        for(UriPermission p:resolver.getPersistedUriPermissions())if(p.isReadPermission()&&p.getUri().equals(root))return true;
        return false;
    }
    private synchronized Entry add(String parent,Uri root,Uri uri,String name,String mime,long size,int flags){
        String key=root+"\n"+uri+"\n"+parent;
        String id=keys.get(key); if(id==null){
            if(entries.size()>=MAX_ENTRIES)throw new IllegalStateException("Too many files in this session; restart the renderer.");
            id=UUID.randomUUID().toString();keys.put(key,id);
        }
        Entry e=new Entry(id,parent,name==null?"Document":name,mime==null?"application/octet-stream":mime,root,uri,size,flags);
        entries.put(id,e);return e;
    }
    private synchronized Entry entry(String id)throws IOException{
        Entry e=entries.get(id);if(e==null||!granted(e.grant))throw new IOException("File access expired. Choose the file or folder again.");
        return e;
    }
    private Entry describe(String parent,Uri grant,Uri uri)throws Exception{
        try(Cursor c=resolver.query(uri,COLS,null,null,null)){
            if(c==null||!c.moveToFirst())throw new IOException("Document unavailable");
            return add(parent,grant,uri,c.getString(1),c.getString(2),c.isNull(3)?-1:c.getLong(3),c.isNull(4)?0:c.getInt(4));
        }
    }
    private static byte[] json(JSONObject o){return o.toString().getBytes(StandardCharsets.UTF_8);}
    byte[] list(String id)throws Exception {return list(id,0);}
    byte[] list(String id,int offset)throws Exception {
        if(offset<0||offset>MAX_ENTRIES)throw new IOException("Invalid folder page");
        List<Entry> result=new ArrayList<>();String parent="",name="Files";boolean truncated=false,canCreate=false;
        if(id==null||id.isEmpty()){
            int skipped=0;
            for(UriPermission p:resolver.getPersistedUriPermissions()){
                if(!p.isReadPermission())continue;
                if(skipped++<offset)continue;
                Uri grant=p.getUri();
                try{
                    Uri root=DocumentsContract.isTreeUri(grant)?DocumentsContract.buildDocumentUriUsingTree(grant,DocumentsContract.getTreeDocumentId(grant)):grant;
                    result.add(describe("",grant,root));
                }catch(Exception ignored){}
                if(result.size()>=MAX_CHILDREN){truncated=true;break;}
            }
        }else{
            Entry folder=entry(id);if(!folder.dir()||!DocumentsContract.isTreeUri(folder.grant))throw new IOException("Not an authorized folder");
            name=folder.name;parent=folder.parent;canCreate=writable(folder.grant)&&(folder.flags&Document.FLAG_DIR_SUPPORTS_CREATE)!=0;
            Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(folder.grant,DocumentsContract.getDocumentId(folder.uri));
            try(Cursor c=resolver.query(children,COLS,null,null,null)){
                if(c!=null){int skipped=0;while(c.moveToNext()){
                    if(skipped++<offset)continue;
                    if(result.size()>=MAX_CHILDREN){truncated=true;break;}
                    Uri u=DocumentsContract.buildDocumentUriUsingTree(folder.grant,c.getString(0));
                    result.add(add(folder.id,folder.grant,u,c.getString(1),c.getString(2),c.isNull(3)?-1:c.getLong(3),c.isNull(4)?0:c.getInt(4)));
                }}
            }
        }
        result.sort(Comparator.comparing((Entry e)->!e.dir()).thenComparing(e->e.name.toLowerCase(Locale.ROOT)));
        JSONArray array=new JSONArray();for(Entry e:result)array.put(e.json(writable(e.grant)));
        return json(new JSONObject().put("ok",true).put("id",id==null?"":id).put("parent",parent).put("name",name).put("entries",array).put("truncated",truncated).put("nextOffset",truncated?offset+result.size():-1).put("canCreate",canCreate));
    }
    byte[] importBytes(String id)throws Exception{
        Entry e=entry(id);if(e.dir())throw new IOException("Select a file");
        String n=e.name.toLowerCase(java.util.Locale.ROOT);
        int max=n.endsWith(".glb")?PlatformStore.MAX_MODEL:n.endsWith(".json")||n.endsWith(".html")?240000:n.matches(".+\\.(nes|sfc|smc|gb|gbc|gba|md|gen|smd|state)$")?16*1024*1024:0;
        if(max==0)throw new IOException("Choose a GLB, JSON world, HTML, ROM or save state file");
        try(InputStream in=resolver.openInputStream(e.uri)){return PlatformStore.read(in,max);}
    }
    byte[] preview(String id)throws Exception{
        Entry e=entry(id);if(e.dir())throw new IOException("Select a file");
        JSONObject result=e.json(writable(e.grant)).put("ok",true).put("kind","info");
        if(e.mime.startsWith("text/")||e.mime.equals("application/json")||e.mime.equals("application/xml")||e.name.matches("(?i).+\\.(md|txt|log|csv|json|xml|js|py|html|css|yaml|yml|java|kt|sh)$")){
            try(InputStream in=resolver.openInputStream(e.uri)){
                if(in==null)throw new IOException("Cannot read file");
                byte[] buffer=new byte[16385];int n=0,k;
                while(n<buffer.length&&(k=in.read(buffer,n,buffer.length-n))>0)n+=k;
                result.put("kind","text").put("text",new String(buffer,0,Math.min(n,16384),StandardCharsets.UTF_8)).put("truncated",n>16384);
            }
        }else if(e.mime.startsWith("image/")&&!e.mime.equals("image/svg+xml")){
            BitmapFactory.Options o=new BitmapFactory.Options();o.inJustDecodeBounds=true;
            try(InputStream in=resolver.openInputStream(e.uri)){BitmapFactory.decodeStream(in,null,o);}
            if(o.outWidth<=0||o.outHeight<=0)throw new IOException("Unsupported image");
            o.inSampleSize=1;while(Math.max(o.outWidth,o.outHeight)/o.inSampleSize>1280)o.inSampleSize*=2;
            o.inJustDecodeBounds=false;
            try(InputStream in=resolver.openInputStream(e.uri)){
                Bitmap b=BitmapFactory.decodeStream(in,null,o);if(b!=null){try{image(result,b);}finally{b.recycle();}}
            }
        }else if(e.mime.equals("application/pdf")){
            try(ParcelFileDescriptor fd=resolver.openFileDescriptor(e.uri,"r"); PdfRenderer pdf=new PdfRenderer(fd)){
                if(pdf.getPageCount()>0)try(PdfRenderer.Page page=pdf.openPage(0)){
                    float scale=Math.min(1f,1200f/Math.max(page.getWidth(),page.getHeight()));
                    Bitmap b=Bitmap.createBitmap(Math.max(1,(int)(page.getWidth()*scale)),Math.max(1,(int)(page.getHeight()*scale)),Bitmap.Config.ARGB_8888);
                    try{b.eraseColor(Color.WHITE);page.render(b,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);image(result,b);result.put("pages",pdf.getPageCount());}finally{b.recycle();}
                }
            }
        }
        return json(result);
    }
    private boolean writable(Uri root){
        for(UriPermission p:resolver.getPersistedUriPermissions())if(p.isReadPermission()&&p.isWritePermission()&&p.getUri().equals(root))return true;
        return false;
    }
    private static String validName(String name)throws IOException{
        if(name.isEmpty()||name.length()>128||!name.equals(name.trim())||".".equals(name)||"..".equals(name)||name.indexOf('/')>=0||name.indexOf((char)92)>=0||name.matches("(?s).*[\\p{Cntrl}].*"))
            throw new IOException("Invalid file or folder name.");
        return name;
    }
    synchronized byte[] mutate(JSONObject d)throws Exception{
        Entry cached=entry(d.getString("id"));
        if(!writable(cached.grant))throw new SecurityException("This file or folder does not have write access.");
        Entry e=describe(cached.parent,cached.grant,cached.uri);
        String op=d.getString("op");
        switch(op){
            case "mkdir":case "createText":{
                if(!e.dir()||!DocumentsContract.isTreeUri(e.grant)||(e.flags&Document.FLAG_DIR_SUPPORTS_CREATE)==0)throw new IOException("This folder cannot create documents.");
                String name=validName(d.getString("name"));
                Uri created=DocumentsContract.createDocument(resolver,e.uri,op.equals("mkdir")?Document.MIME_TYPE_DIR:"text/plain",name);
                if(created==null)throw new IOException("Provider declined creation.");
                break;
            }
            case "rename":{
                if(e.parent.isEmpty()||(e.flags&Document.FLAG_SUPPORTS_RENAME)==0)throw new IOException("This document cannot be renamed.");
                if(!e.name.equals(d.getString("expectedName")))throw new IOException("File changed. Refresh first.");
                if(DocumentsContract.renameDocument(resolver,e.uri,validName(d.getString("name")))==null)throw new IOException("Provider declined rename.");
                break;
            }
            case "writeText":{
                if(e.dir()||(e.flags&Document.FLAG_SUPPORTS_WRITE)==0)throw new IOException("This file cannot be edited.");
                String expected=d.getString("expectedText"),text=d.getString("text");byte[] previous=expected.getBytes(StandardCharsets.UTF_8),next=text.getBytes(StandardCharsets.UTF_8);
                if(previous.length>8192||next.length>8192)throw new IOException("Text editor limit is 8 KB.");
                try(InputStream in=resolver.openInputStream(e.uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                    if(in==null)throw new IOException("Cannot read file.");
                    byte[] buf=new byte[2048];int n;while((n=in.read(buf))!=-1){if(out.size()+n>8192)throw new IOException("File too large.");out.write(buf,0,n);}
                    if(!Arrays.equals(out.toByteArray(),previous))throw new IOException("File changed or is not UTF-8. Refresh first.");
                }
                if(!Boolean.TRUE.equals(d.opt("confirm")))throw new IOException("Save not confirmed.");
                try(OutputStream out=resolver.openOutputStream(e.uri,"wt")){
                    if(out==null)throw new IOException("Cannot write file.");out.write(next);out.flush();
                }
                break;
            }
            case "delete":{
                if(e.dir()||e.parent.isEmpty()||(e.flags&Document.FLAG_SUPPORTS_DELETE)==0)throw new IOException("This file cannot be deleted.");
                if(!Boolean.TRUE.equals(d.opt("confirm"))||!e.name.equals(d.getString("expectedName")))throw new IOException("File deletion not confirmed.");
                if(!DocumentsContract.deleteDocument(resolver,e.uri))throw new IOException("Provider declined deletion.");
                break;
            }
            default:throw new IOException("Unsupported file operation.");
        }
        return json(new JSONObject().put("ok",true));
    }
    private static void image(JSONObject result,Bitmap b)throws Exception{
        ByteArrayOutputStream out=new ByteArrayOutputStream();b.compress(Bitmap.CompressFormat.JPEG,80,out);
        result.put("kind","image").put("image",Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP));
    }
}
