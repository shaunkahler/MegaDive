import * as THREE from './three.module.min.js';
import {makeWorld,disposeWorld} from './world-layout.js?v=2';
import {createObjectLayer} from './world-objects.js';
import {initializePhysics,PhysicalWorld} from './physical-world.js';
import {DOCK_HEIGHT,DOCK_GAP,panelRayHit,flatVerticalFov} from './spatial-controls.js';
import {hitFurniture} from './lounge.js?v=2';
export function createSpatialRuntime(canvas,board,dockBoard){
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:true});
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.xr.enabled=true;renderer.xr.setFramebufferScaleFactor(.9);
  const scene=new THREE.Scene(),rig=new THREE.Group(),camera=new THREE.PerspectiveCamera(60,1,.04,240);
  scene.add(rig);rig.add(camera);camera.position.y=1.68;
  scene.add(new THREE.HemisphereLight(0xe8f7ff,0x7d886d,2.0));
  const sun=new THREE.DirectionalLight(0xffe5c4,2.1);sun.position.set(-15,30,12);scene.add(sun);
  let world=null,panelPose=null,width=0,height=0,physics=null,physicsReady=false,objects=[],assetLoader=null,poses=[],lastTime=0,simulationFrozen=false,metrics={fps:0,drawCalls:0,triangles:0,objects:0,physics:'Starting'};
  const authored=createObjectLayer(scene);
  const rebuildPhysics=()=>{physics?.dispose();physics=null;if(physicsReady&&world){try{physics=new PhysicalWorld(world.blocks,objects);metrics.physics='Rapier'}catch(e){metrics.physics='Fallback';console.warn(e)}}};
  initializePhysics().then(ok=>{physicsReady=ok;metrics.physics=ok?'Rapier':'Fallback';rebuildPhysics()});

  const panel=new THREE.Group();scene.add(panel);
  const texture=c=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.minFilter=THREE.LinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=false;return t};
  const surface=texture(board),dock=texture(dockBoard);
  const mat=(map)=>new THREE.MeshBasicMaterial({map,transparent:true,toneMapped:false,depthTest:false,depthWrite:false});
  const screen=new THREE.Mesh(new THREE.PlaneGeometry(1,1),mat(surface)),tabs=new THREE.Mesh(new THREE.PlaneGeometry(1,1),mat(dock));
  screen.renderOrder=tabs.renderOrder=101;panel.add(screen,tabs);
  const toastCanvas=document.createElement('canvas');toastCanvas.width=960;toastCanvas.height=150;const toastCtx=toastCanvas.getContext('2d'),toastTex=texture(toastCanvas);
  const toastMesh=new THREE.Mesh(new THREE.PlaneGeometry(2.9,.45),mat(toastTex));scene.add(toastMesh);toastMesh.renderOrder=102;toastMesh.visible=false;let toastUntil=0;
  // A small text-only world-space anchor appears only while pointing at furniture.
  const cueCanvas=document.createElement('canvas');cueCanvas.width=384;cueCanvas.height=100;
  const cueCtx=cueCanvas.getContext('2d'),cueTexture=texture(cueCanvas),cue=new THREE.Sprite(new THREE.SpriteMaterial({map:cueTexture,transparent:true,depthWrite:false,toneMapped:false}));
  scene.add(cue);cue.scale.set(1.02,.26,1);cue.visible=false;let cueLabel='';
  function setFurnitureCue(hit,label=''){
    cue.visible=!!hit;if(!hit)return;
    cue.position.fromArray(hit.target.cue);if(label===cueLabel)return;cueLabel=label;
    cueCtx.clearRect(0,0,384,100);cueCtx.textAlign='center';cueCtx.textBaseline='middle';cueCtx.lineJoin='round';cueCtx.font='650 41px system-ui';cueCtx.strokeStyle='#172432';cueCtx.lineWidth=8;cueCtx.fillStyle='#fff';cueCtx.strokeText(label,192,50,358);cueCtx.fillText(label,192,50,358);cueTexture.needsUpdate=true;
  }
  const beamMat=new THREE.MeshBasicMaterial({color:0xb1ffe9,toneMapped:false}),beamGeo=new THREE.CylinderGeometry(.003,.003,1,6),pointGeo=new THREE.SphereGeometry(.018,8,6);
  beamMat.transparent=true;beamMat.depthTest=false;beamMat.depthWrite=false;
  const beams=Array.from({length:2},()=>{const g=new THREE.Group(),beam=new THREE.Mesh(beamGeo,beamMat),point=new THREE.Mesh(pointGeo,beamMat);beam.renderOrder=102;point.renderOrder=103;g.add(beam,point);scene.add(g);g.visible=false;return {g,beam,point}});
  // Media slots have independent lifetimes; only allocate textures when used.
  const mediaSlots=new Map();
  function clearMedia(slot='default'){const media=mediaSlots.get(slot);if(!media)return;scene.remove(media.mesh);media.mesh.geometry.dispose();media.mesh.material.dispose();media.texture.dispose();mediaSlots.delete(slot)}
  function setMedia(source,pose,kind,slot='default'){
    clearMedia(slot);const tex=kind==='video'?new THREE.VideoTexture(source):texture(source);
    tex.colorSpace=THREE.SRGBColorSpace;tex.minFilter=tex.magFilter=THREE.LinearFilter;tex.generateMipmaps=false;
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:tex,toneMapped:false}));
    scene.add(mesh);mediaSlots.set(slot,{mesh,texture:tex,kind,pose});placeMedia(pose,slot);
  }
  function placeMedia(p,slot='default'){const media=mediaSlots.get(slot);if(!media)return;media.pose={...p};media.mesh.position.set(p.x,p.y,p.z);media.mesh.rotation.y=p.yaw;media.mesh.scale.set(p.w,p.h,1);media.mesh.visible=p.visible}
  const a=new THREE.Vector3(),b=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
  return {
    switchWorld(id){cue.visible=false;if(world){scene.remove(world.group);disposeWorld(world)}world=makeWorld(id);scene.add(world.group);scene.background=new THREE.Color(world.background);scene.fog=new THREE.Fog(world.fog,35,130);authored.clear();objects=[];rebuildPhysics();return world},
    loadObjects(doc,loader){objects=doc.objects||[];assetLoader=loader;authored.install(objects,loader);scene.background.set(doc.sky);scene.fog.color.set(doc.sky);rebuildPhysics()},
    selectObject(id){authored.select(id)},hitObject(ray,max){return authored.hit(ray,max)},previewTransform(id,p){authored.transform(id,p)},hideObject(id){authored.hide(id)},showObject(id){authored.show(id)},spinObject(id){authored.toggleSpin(id)},
    setFurnitureCue,
    seatedStep(dt){if(physics)poses=physics.passiveStep(dt)},
    physicsStep(p,dx,dz,dt,opts){if(!physics)return null;const result=physics.step(p,dx,dz,dt,opts);poses=result.poses;return result},
    jump(flying){if(!physics)return false;physics.jump(flying);return true},
    toast(text,head,yaw){toastCtx.clearRect(0,0,960,150);toastCtx.strokeStyle='#0c1f33';toastCtx.lineJoin='round';toastCtx.lineWidth=7;toastCtx.fillStyle='#fff';toastCtx.font='600 35px system-ui';toastCtx.textAlign='center';toastCtx.textBaseline='middle';toastCtx.strokeText(String(text).slice(0,120),480,75,920);toastCtx.fillText(String(text).slice(0,120),480,75,920);toastTex.needsUpdate=true;toastMesh.position.set(head[0]-Math.sin(yaw)*3,head[1]+.95,head[2]-Math.cos(yaw)*3);toastMesh.rotation.y=yaw;toastMesh.visible=true;toastUntil=performance.now()+4000},
    metrics(){return {...metrics}},map(){return {bounds:world?.bounds||20,blocks:world?.blocks||[],objects:objects.map(o=>({id:o.id,position:o.position,scale:o.scale,color:o.color}))}},
    setPanel(p){
      panelPose={...p};panel.visible=p.visible;tabs.visible=p.dockVisible!==false;
      panel.position.set(p.x,p.y,p.z);panel.rotation.y=p.yaw;screen.scale.set(p.w,p.h,1);
      tabs.scale.set(p.w,DOCK_HEIGHT,1);tabs.position.y=-p.h/2-DOCK_GAP-DOCK_HEIGHT/2;
    },
    setMedia,placeMedia,clearMedia,markMediaDirty(slot='default'){const media=mediaSlots.get(slot);if(media?.kind!=='video'&&media)media.texture.needsUpdate=true},
    markBoardDirty(){surface.needsUpdate=true},markDockDirty(){dock.needsUpdate=true},
    setSimulationFrozen(frozen){
      if(simulationFrozen===!!frozen)return;
      simulationFrozen=!!frozen;authored.resetClock();lastTime=0;
      if(simulationFrozen){metrics.fps=0;metrics.drawCalls=0;metrics.triangles=0}
    },
    setLoop(fn){renderer.setAnimationLoop(fn)},
    async startXR(session,type,space){renderer.xr.setReferenceSpaceType(type);camera.position.set(0,0,0);camera.rotation.set(0,0,0);await renderer.xr.setSession(session);renderer.xr.setReferenceSpace(space)},
    render(player,baseHeight,isXR,rays=[],time=performance.now(),viewOffset=null){
      // Tracked XR eye poses and the game texture still render, but no authored
      // object motion or per-frame physics-pose/helper work runs during capture.
      if(!simulationFrozen)authored.update(time,poses);toastMesh.visible=isXR&&!panel.visible&&performance.now()<toastUntil;
      rig.position.set(player.x,(player.y||0)+(isXR?baseHeight:0),player.z);rig.rotation.y=player.yaw;
      if(!isXR){
        const w=canvas.clientWidth||1,h=canvas.clientHeight||1;
        if(w!==width||h!==height){width=w;height=h;renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.6));renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=flatVerticalFov(w,h);camera.updateProjectionMatrix()}
        camera.position.set(0,1.68,0);camera.rotation.set(player.pitch,0,0);
        if(viewOffset){camera.fov=viewOffset.fov||flatVerticalFov(w,h);camera.setViewOffset(w,h,viewOffset.x,viewOffset.y,w,h)}
      }
      beams.forEach(({g,beam,point},i)=>{const r=rays[i];g.visible=!!r;if(!r)return;const candidates=[panelRayHit(panelPose||{},r),...[...mediaSlots.values()].map(m=>panelRayHit(m.pose||{},r)),authored.hit(r,5),hitFurniture(world,r)].filter(Boolean).sort((a,b)=>a.t-b.t),length=candidates[0]?.t??3.5;a.fromArray(r.o);b.fromArray(r.d);beam.position.copy(a).addScaledVector(b,length/2);beam.quaternion.setFromUnitVectors(up,b);beam.scale.y=length;point.position.copy(a).addScaledVector(b,length)});
      try{renderer.render(scene,camera)}finally{if(!isXR&&viewOffset){camera.fov=flatVerticalFov(width,height);camera.clearViewOffset()}}
      if(lastTime>0&&time>lastTime){const fps=1000/(time-lastTime);metrics.fps=metrics.fps?metrics.fps*.93+fps*.07:fps}
      lastTime=time;metrics.drawCalls=renderer.info.render.calls;metrics.triangles=renderer.info.render.triangles;metrics.objects=objects.length;
    }
  };
}
