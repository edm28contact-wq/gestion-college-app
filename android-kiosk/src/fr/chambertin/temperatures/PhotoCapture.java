package fr.chambertin.temperatures;

import android.app.Dialog;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.hardware.Camera;
import android.util.Base64;
import android.view.*;
import android.widget.*;
import java.io.ByteArrayOutputStream;

@SuppressWarnings("deprecation")
final class PhotoCapture {
    interface Result{void done(String jpeg,String error);}
    private final MainActivity activity;
    private final Result result;
    private Dialog dialog;
    private Camera camera;
    private Button shutter;
    private boolean finished;
    private int rotation;
    PhotoCapture(MainActivity activity,Result result){this.activity=activity;this.result=result;}
    void show(){
        try{
            dialog=new Dialog(activity);dialog.setTitle("Photo de preuve");
            LinearLayout box=new LinearLayout(activity);box.setOrientation(LinearLayout.VERTICAL);
            SurfaceView preview=new SurfaceView(activity);
            box.addView(preview,new LinearLayout.LayoutParams(-1,0,1));
            shutter=new Button(activity);shutter.setText("Prendre la photo");shutter.setEnabled(false);box.addView(shutter);
            Button cancel=new Button(activity);cancel.setText("Annuler");box.addView(cancel);cancel.setOnClickListener(v->close());
            dialog.setContentView(box);dialog.setOnDismissListener(d->complete("","Photo annulée"));
            preview.getHolder().addCallback(new SurfaceHolder.Callback(){
                public void surfaceCreated(SurfaceHolder holder){
                    try{
                        int id=0;Camera.CameraInfo info=new Camera.CameraInfo();
                        for(int i=0;i<Camera.getNumberOfCameras();i++){Camera.getCameraInfo(i,info);if(info.facing==Camera.CameraInfo.CAMERA_FACING_BACK){id=i;break;}}
                        Camera.getCameraInfo(id,info);camera=Camera.open(id);
                        int r=activity.getWindowManager().getDefaultDisplay().getRotation();
                        int degrees=r==Surface.ROTATION_90?90:r==Surface.ROTATION_180?180:r==Surface.ROTATION_270?270:0;
                        rotation=(info.orientation-degrees+360)%360;
                        camera.setDisplayOrientation(info.facing==Camera.CameraInfo.CAMERA_FACING_FRONT?(360-(info.orientation+degrees)%360)%360:rotation);
                        Camera.Parameters params=camera.getParameters();
                        Camera.Size best=null;
                        for(Camera.Size size:params.getSupportedPictureSizes())if(size.width>=640&&size.height>=480&&(best==null||size.width*size.height<best.width*best.height))best=size;
                        if(best!=null)params.setPictureSize(best.width,best.height);
                        params.setJpegQuality(80);camera.setParameters(params);camera.setPreviewDisplay(holder);camera.startPreview();shutter.setEnabled(true);
                    }catch(Exception e){complete("","Caméra indisponible");}
                }
                public void surfaceChanged(SurfaceHolder h,int f,int w,int he){}
                public void surfaceDestroyed(SurfaceHolder h){release();}
            });
            shutter.setOnClickListener(v->{
                shutter.setEnabled(false);
                try{camera.takePicture(null,null,(data,c)->{
                    try{
                        BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(data,0,data.length,opts);opts.inSampleSize=Math.max(1,Integer.highestOneBit(Math.max(opts.outWidth,opts.outHeight)/800));opts.inJustDecodeBounds=false;
                        Bitmap bmp=BitmapFactory.decodeByteArray(data,0,data.length,opts);if(bmp==null)throw new IllegalStateException();
                        float scale=Math.min(1f,960f/Math.max(bmp.getWidth(),bmp.getHeight()));
                        Matrix m=new Matrix();m.postScale(scale,scale);m.postRotate(rotation);
                        Bitmap output=Bitmap.createBitmap(bmp,0,0,bmp.getWidth(),bmp.getHeight(),m,true);
                        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                        for(int quality=82;quality>=35;quality-=10){bytes.reset();output.compress(Bitmap.CompressFormat.JPEG,quality,bytes);if(bytes.size()<=295000)break;}
                        if(output!=bmp)output.recycle();bmp.recycle();
                        if(bytes.size()>295000)throw new IllegalStateException();
                        complete(Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP),"");
                    }catch(Exception e){complete("","Photo non exploitable. Réessayez.");}
                });}catch(Exception e){complete("","Capture impossible");}
            });
            dialog.show();dialog.getWindow().setLayout(-1,-1);
        }catch(Exception e){complete("","Caméra indisponible");}
    }
    private void release(){if(camera!=null){try{camera.stopPreview();}catch(Exception ignored){}try{camera.release();}catch(Exception ignored){}camera=null;}}
    void close(){complete("","Photo annulée");}
    private void complete(String jpeg,String error){
        if(finished)return;finished=true;release();
        if(dialog!=null&&dialog.isShowing())dialog.dismiss();
        result.done(jpeg,error);
    }
}
