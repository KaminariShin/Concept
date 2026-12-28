/* REDLINE — вертикальное демо ядра (CONCEPT.md §5–§10)
   Основа: FP-паркур + хват двумя руками (stamina) + Flow/REDLINE + Наводнение.
   Палитра семантическая (§10): оранжевый=путь/зацепы, красный=угроза,
   зелёный=чекпойнт, жёлтый=метки, пурпурный=цель/мета; фон — нейтральные
   вариации по районам (§4). */
import * as THREE from 'three';

/* ---------- utils ---------- */
const clamp=(v,a,b)=>v<a?a:(v>b?b:v);
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);
function mulberry32(seed){let s=seed>>>0;return function(){s|=0;s=(s+0x6D2B79F5)|0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}
const el=id=>document.getElementById(id);

/* ---------- palette ---------- */
const PAL={orange:0xff7a1c,red:0xff2d2d,green:0x27d97f,yellow:0xffd23f,purple:0xa44bff};
const REDCOL=new THREE.Color(PAL.red);
const DISTRICTS=[
  ['ХОЛОДНЫЙ СТАРТ',0xd6dade],
  ['КРЕМОВЫЙ ЯРУС',0xe4ddcf],
  ['БЕТОННЫЙ ПОЯС',0xccd0d4],
  ['СЛОНОВАЯ КОСТЬ',0xe8e3d8],
  ['ГРАФИТ',0xbfc3c8],
  ['ЭМАЛЬ',0xdfe5e8],
  ['ЖЕМЧУГ',0xdcdedc],
  ['ТЁПЛЫЙ ПЕСОК',0xe6dbc6],
  ['ПАСМУРНЫЙ ЯРУС',0xc8ccd0],
  ['ПЕРЛАМУТР',0xe2e0da],
  ['ГИПС',0xdde0e2],
  ['КРАСНАЯ ЛИНИЯ',0xd8d2cf],
];

/* ---------- renderer / scene ---------- */
const renderer=new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.setSize(innerWidth,innerHeight);
document.body.appendChild(renderer.domElement);
const canvas=renderer.domElement;

const scene=new THREE.Scene();
const bgSky=new THREE.Color(0xd6dade);
scene.background=bgSky;
scene.fog=new THREE.Fog(0xd6dade,30,170);
const camera=new THREE.PerspectiveCamera(78,innerWidth/innerHeight,0.08,500);
camera.rotation.order='YXZ';
scene.add(camera);

const hemi=new THREE.HemisphereLight(0xffffff,0x8a8f94,1.05);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffffff,0.85);sun.position.set(60,120,40);scene.add(sun);

/* ---------- shared materials / geometry ---------- */
const unitBox=new THREE.BoxGeometry(1,1,1);
const octaGeo=new THREE.OctahedronGeometry(0.3);
const grayMat=new THREE.MeshLambertMaterial({color:0xcfd4d9});
const greenMat=new THREE.MeshLambertMaterial({color:PAL.green,emissive:PAL.green,emissiveIntensity:0.35});
const orangeMat=new THREE.MeshLambertMaterial({color:PAL.orange,emissive:PAL.orange,emissiveIntensity:0.22});
const yellowMat=new THREE.MeshLambertMaterial({color:PAL.yellow,emissive:PAL.yellow,emissiveIntensity:0.5});
const purpleMat=new THREE.MeshLambertMaterial({color:PAL.purple,emissive:PAL.purple,emissiveIntensity:0.8});

/* ---------- flood (Наводнение, §8) ---------- */
const floodMat=new THREE.MeshBasicMaterial({color:PAL.red,transparent:true,opacity:0.85,side:THREE.DoubleSide});
const floodMesh=new THREE.Mesh(new THREE.PlaneGeometry(600,600),floodMat);
floodMesh.rotation.x=-Math.PI/2;scene.add(floodMesh);
const floodGlowMat=new THREE.MeshBasicMaterial({color:0xff5533,transparent:true,opacity:0.26,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,depthWrite:false});
const floodGlow=new THREE.Mesh(new THREE.PlaneGeometry(600,600),floodGlowMat);
floodGlow.rotation.x=-Math.PI/2;scene.add(floodGlow);

/* ---------- world data ---------- */
let solids=[],shards=[],pads=[],beacon=null;
let cityGroup=null,spawnYaw=0;
const TIERS=16;
function addSolid(cx,cy,cz,sx,sy,sz,cat,opts={}){
  solids.push({minx:cx-sx/2,maxx:cx+sx/2,miny:cy-sy/2,maxy:cy+sy/2,minz:cz-sz/2,maxz:cz+sz/2,cat,grab:!!opts.grab,bar:!!opts.bar});
}
function spawnShard(x,y,z){
  const m=new THREE.Mesh(octaGeo,yellowMat);
  m.position.set(x,y,z);cityGroup.add(m);
  shards.push({x,y,z,mesh:m,taken:false});
}
function buildInstanced(list,mat){
  if(!list.length)return;
  const im=new THREE.InstancedMesh(unitBox,mat,list.length);
  const M=new THREE.Matrix4();
  list.forEach((b,i)=>{M.makeScale(b[3],b[4],b[5]);M.setPosition(b[0],b[1],b[2]);im.setMatrixAt(i,M);});
  im.instanceMatrix.needsUpdate=true;
  cityGroup.add(im);
}

/* ---------- city generation (§7): башни + балки + лестницы уступов ---------- */
function genCity(seed){
  if(cityGroup){
    scene.remove(cityGroup);
    cityGroup.traverse(o=>{if(o.geometry&&o.geometry!==unitBox&&o.geometry!==octaGeo)o.geometry.dispose();});
  }
  cityGroup=new THREE.Group();scene.add(cityGroup);
  solids=[];shards=[];pads=[];beacon=null;
  const rng=mulberry32(seed);
  const gray=[],orange=[];
  const box=(l,cx,cy,cz,sx,sy,sz)=>l.push([cx,cy,cz,sx,sy,sz]);

  // база
  addSolid(0,-1,0,44,2,44,'gray');box(gray,0,-1,0,44,2,44);

  const D=[[1,0],[-1,0],[0,1],[0,-1]];
  let dir=rng()<0.5?0:2;
  let prevC={x:0,z:0},prevHalf=13,prevTop=0;
  for(let t=0;t<TIERS;t++){
    if(rng()<0.45)dir=(dir+(rng()<0.5?1:3))%4;
    let [dx,dz]=D[dir];
    let zone='facade';
    if(t>0){const zr=rng();zone=zr<0.06?'shaft':zr<0.16?'swing':zr<0.42?'drop':zr<0.64?'bridge':zr<0.88?'runway':'facade';}
    let gap=t===0?4:12+rng()*5;
    const tw=11+rng()*6;
    let th=7+rng()*3;
    if(zone==='shaft'){gap=4+rng();th=7+rng()*3;}
    else if(zone==='swing'){gap=13+rng()*5;th=4+rng()*3;}
    else if(zone==='drop'){gap=12+rng()*6;th=-(8+rng()*7);if(prevTop+th<3)th=3-prevTop;}
    else if(zone==='bridge'){gap=14+rng()*8;th=-1+rng()*3;}
    else if(zone==='runway'){gap=12+rng()*5;th=-(2+rng()*2);}
    else{gap=10+rng()*5;th=5+rng()*4;}
    let cx=prevC.x+dx*(prevHalf+gap+tw/2);
    let cz=prevC.z+dz*(prevHalf+gap+tw/2);
    const top=prevTop+th;
    // валидация: цепочка не должна заворачиваться в себя — иначе поздние башни
    // встают поверх ранних разрывов/swing-перекладин (бары в бетоне)
    for(let tries=0;tries<8;tries++){
      const clash=solids.some(b=>{
        if(b.maxy<top-26||b.miny>top)return false;
        return cx-tw/2<b.maxx-0.3&&cx+tw/2>b.minx+0.3&&cz-tw/2<b.maxz-0.3&&cz+tw/2>b.minz+0.3;
      });
      if(!clash)break;
      dir=(dir+1)%4;[dx,dz]=D[dir];
      cx=prevC.x+dx*(prevHalf+gap+tw/2);
      cz=prevC.z+dz*(prevHalf+gap+tw/2);
    }
    // башня
    addSolid(cx,top-13,cz,tw,26,tw,'gray');box(gray,cx,top-13,cz,tw,26,tw); // башня уходит вниз — drop-зонам можно быть ниже
    // wallrun-полоса на грани к прошлой башне — паркурный маршрут наверх без хвата
    if(rng()<0.5&&t>0&&zone==='facade'){
      const offP=(rng()-0.5)*(tw-4);
      const y0p=prevTop+0.8,y1p=top-1.4;
      if(y1p>y0p+3){
        const ph=y1p-y0p,pcy=(y0p+y1p)/2;
        let px2,pz2,psx,psz,lipx,lipz,lsx,lsz;
        if(dx!==0){px2=cx-dx*(tw/2+0.18);pz2=cz+offP;psx=0.35;psz=3.2;lipx=px2-dx*0.62;lipz=pz2;lsx=0.95;lsz=psz;}
        else{px2=cx+offP;pz2=cz-dz*(tw/2+0.18);psx=3.2;psz=0.35;lipx=px2;lipz=pz2-dz*0.62;lsx=psx;lsz=0.95;}
        addSolid(px2,pcy,pz2,psx,ph,psz,'orange',{grab:true});box(orange,px2,pcy,pz2,psx,ph,psz);
        addSolid(lipx,top-1.15,lipz,lsx,0.3,lsz,'orange',{grab:true});box(orange,lipx,top-1.15,lipz,lsx,0.3,lsz); // выступ наверху полосы
      }
    }
    const beamY=prevTop+0.4;
    if(zone!=='swing'&&zone!=='drop'&&zone!=='runway'){
    // балка от края прошлой площадки к фасаду башни (оранжевая: путь)
    const ax=prevC.x+dx*(prevHalf-0.6),az=prevC.z+dz*(prevHalf-0.6);
    const bx=cx-dx*(tw/2+0.15),bz=cz-dz*(tw/2+0.15);
    const blen=Math.hypot(bx-ax,bz-az);
    const bmx=(ax+bx)/2,bmz=(az+bz)/2;
    const bsx=dx!==0?blen:(t===0?1.6:1.3),bsz=dz!==0?blen:(t===0?1.6:1.3);
    addSolid(bmx,beamY,bmz,bsx,0.45,bsz,'orange',{grab:true});box(orange,bmx,beamY,bmz,bsx,0.45,bsz);
    if(t===0){for(const m of [0.3,0.5,0.7])spawnShard(ax+(bx-ax)*m,beamY+0.6,az+(bz-az)*m);}
    else if(rng()<0.8){const m=0.3+rng()*0.4;spawnShard(ax+(bx-ax)*m,beamY+0.6,az+(bz-az)*m);}
    }
    if(zone==='facade'||zone==='runway'){
    let ly=beamY+1.55;
    let side=(dir+2)%4;
    while(ly<top-1.2){
      const off=(rng()-0.5)*(tw-3.6);
      const [nx,nz]=D[side];
      const fx=cx+nx*(tw/2+0.18),fz=cz+nz*(tw/2+0.18);
      let lx,lz,sx,sz;
      if(nx!==0){lx=fx;lz=cz+off;sx=0.5;sz=5;}else{lx=cx+off;lz=fz;sx=5;sz=0.5;}
      addSolid(lx,ly,lz,sx,0.3,sz,'orange',{grab:true});box(orange,lx,ly,lz,sx,0.3,sz);
      if(rng()<0.5)spawnShard(lx+nx*0.6,ly+0.75,lz+nz*0.6);
      ly+=1.05+rng()*0.25; // ступени под vault: вверх можно паркуром, хват — быстрее
      side=(side+(rng()<0.5?1:3))%4;
    }
    }
    if(zone==='facade'){
      // крупные террасы-ступени на грани к прошлой башне: подъём бегом/vault, не только рукой
      let sy2=beamY+1.15,alt=0;
      while(sy2<top-1.0){
        const off3=(alt%2?-1:1)*tw*0.16;
        let hx3,hz3,hsx3,hsz3;
        if(dx!==0){hx3=cx-dx*(tw/2+0.8);hz3=cz+off3;hsx3=1.7;hsz3=tw*0.55;}
        else{hx3=cx+off3;hz3=cz-dz*(tw/2+0.8);hsx3=tw*0.55;hsz3=1.7;}
        addSolid(hx3,sy2,hz3,hsx3,0.4,hsz3,'orange');box(orange,hx3,sy2,hz3,hsx3,0.4,hsz3);
        sy2+=1.15;alt++;
      }
    }
    // зоны: shaft (воллджампы), swing (перекладины), drop (падение с перекатом)
    if(zone==='shaft'){
      const mkPanel=(fx,fz,vert)=>{
        const y0q=Math.max(0.6,prevTop-5.5),y1q=top-1.1,phq=y1q-y0q;
        if(phq<3)return;
        const sxq=vert==='x'?0.35:tw,szq=vert==='x'?tw:0.35;
        addSolid(fx,(y0q+y1q)/2,fz,sxq,phq,szq,'orange',{grab:true});
        box(orange,fx,(y0q+y1q)/2,fz,sxq,phq,szq);
      };
      if(dx!==0){mkPanel(cx-dx*(tw/2+0.18),cz,'x');mkPanel(prevC.x+dx*(prevHalf+0.18),prevC.z,'x');}
      else{mkPanel(cx,cz-dz*(tw/2+0.18),'z');mkPanel(prevC.x,prevC.z+dz*(prevHalf+0.18),'z');}
      const lipx2=dx!==0?cx-dx*(tw/2+0.62):cx,lipz2=dz!==0?cz-dz*(tw/2+0.62):cz;
      addSolid(lipx2,top-1.05,lipz2,dx!==0?0.95:tw,0.3,dz!==0?0.95:tw,'orange',{grab:true});
      box(orange,lipx2,top-1.05,lipz2,dx!==0?0.95:tw,0.3,dz!==0?0.95:tw);
      const mxq=(prevC.x+dx*prevHalf+cx-dx*(tw/2))/2,mzq=(prevC.z+dz*prevHalf+cz-dz*(tw/2))/2;
      for(let my=prevTop+1.2;my<top-1;my+=2.2)spawnShard(mxq,my,mzq);
    }
    if(zone==='swing'){
      const Esx=prevC.x+dx*prevHalf,Esz=prevC.z+dz*prevHalf,Efx=cx-dx*(tw/2),Efz=cz-dz*(tw/2);
      const nb=Math.max(3,Math.round(gap/3.2));
      for(let bi=0;bi<nb;bi++){
        const f=(bi+1)/(nb+1);
        const bx3=Esx+(Efx-Esx)*f,bz3=Esz+(Efz-Esz)*f,by3=beamY+2.7-bi*0.4;
        const bsx3=dx!==0?0.22:5.2,bsz3=dz!==0?0.22:5.2;
        addSolid(bx3,by3,bz3,bsx3,0.22,bsz3,'orange',{grab:true,bar:true});
        box(orange,bx3,by3,bz3,bsx3,0.22,bsz3);
        spawnShard(bx3,by3-0.7,bz3);
      }
      spawnShard(Efx-dx*1.5,beamY+3.6,Efz-dz*1.5); // метка за чистую swing-линию
      // страховка: островок посреди пролёта + панель на посадочной грани (медленный маршрут)
      const msx3=(Esx+Efx)/2,msz3=(Esz+Efz)/2;
      addSolid(msx3,beamY-5,msz3,4.5,10,4.5,'gray');box(gray,msx3,beamY-5,msz3,4.5,10,4.5);
      const swTop=top-1.2,swBot=beamY-0.5,swPh=swTop-swBot;
      if(swPh>2){
        if(dx!==0){addSolid(cx-dx*(tw/2+0.18),(swTop+swBot)/2,cz,0.35,swPh,tw*0.6,'orange',{grab:true});box(orange,cx-dx*(tw/2+0.18),(swTop+swBot)/2,cz,0.35,swPh,tw*0.6);}
        else{addSolid(cx,(swTop+swBot)/2,cz-dz*(tw/2+0.18),tw*0.6,swPh,0.35,'orange',{grab:true});box(orange,cx,(swTop+swBot)/2,cz-dz*(tw/2+0.18),tw*0.6,swPh,0.35);}
      }
    }
    if(zone==='bridge'){
      // островок посреди разрыва: страховка при падении с балки + метка
      const mx5=(prevC.x+dx*prevHalf+cx-dx*(tw/2))/2,mz5=(prevC.z+dz*prevHalf+cz-dz*(tw/2))/2;
      addSolid(mx5,beamY-5,mz5,4.5,10,4.5,'gray');box(gray,mx5,beamY-5,mz5,4.5,10,4.5);
      spawnShard(mx5,beamY+1.1,mz5);
    }
    if(zone==='runway'){
      const Esx=prevC.x+dx*prevHalf,Esz=prevC.z+dz*prevHalf,Efx=cx-dx*(tw/2),Efz=cz-dz*(tw/2);
      const deckY=Math.min(prevTop,top)-2.2;
      const mx6=(Esx+Efx)/2,mz6=(Esz+Efz)/2,bl6=Math.hypot(Efx-Esx,Efz-Esz);
      addSolid(mx6,deckY,mz6,dx!==0?bl6:1.4,0.4,dx!==0?1.4:bl6,'orange',{grab:true});
      box(orange,mx6,deckY,mz6,dx!==0?bl6:1.4,0.4,dx!==0?1.4:bl6);
      spawnShard(mx6,deckY+1.2,mz6);
      const rwTop=top-1.0,rwBot=deckY-0.4,rwPh=rwTop-rwBot;
      if(rwPh>2){
        if(dx!==0){addSolid(cx-dx*(tw/2+0.18),(rwTop+rwBot)/2,cz,0.35,rwPh,tw*0.6,'orange',{grab:true});box(orange,cx-dx*(tw/2+0.18),(rwTop+rwBot)/2,cz,0.35,rwPh,tw*0.6);}
        else{addSolid(cx,(rwTop+rwBot)/2,cz-dz*(tw/2+0.18),tw*0.6,rwPh,0.35,'orange',{grab:true});box(orange,cx,(rwTop+rwBot)/2,cz-dz*(tw/2+0.18),tw*0.6,rwPh,0.35);}
      }
    }
    if(zone==='drop'){
      const Esx=prevC.x+dx*prevHalf,Esz=prevC.z+dz*prevHalf,Efx=cx-dx*(tw/2),Efz=cz-dz*(tw/2);
      for(const f of [0.25,0.5,0.75]){
        const px4=Esx+(Efx-Esx)*f,pz4=Esz+(Efz-Esz)*f;
        const py4=lerp(prevTop+1,top+1,f)-Math.sin(f*Math.PI)*1.2;
        spawnShard(px4,py4,pz4);
      }
    }
    // труба-шорткат
    if(rng()<0.5&&th>9.5){
      const pf=(rng()*4)|0;const [pnx,pnz]=D[pf];
      const pfx=cx+pnx*(tw/2+0.15),pfz=cz+pnz*(tw/2+0.15);
      const off2=(rng()-0.5)*(tw-2);
      const px0=pnx!==0?pfx:cx+off2;
      const pz0=pnz!==0?pfz:cz+off2;
      const p0=beamY+2.6;
      const plen=Math.min(top-p0-1.0,4.5+rng()*2);
      if(plen>2){addSolid(px0,p0+plen/2,pz0,0.3,plen,0.3,'orange',{grab:true});box(orange,px0,p0+plen/2,pz0,0.3,plen,0.3);}
    }
    // крышные блоки: vault-цепочки и перекаты по крышам
    const propsN=1+((rng()*2)|0);
    for(let pi=0;pi<propsN;pi++){
      const ps=1.1+rng()*0.8,ph2=0.55;
      const pox=cx+(rng()-0.5)*(tw-2.4),poz=cz+(rng()-0.5)*(tw-2.4);
      if(Math.hypot(pox-cx,poz-cz)<1.9)continue;
      addSolid(pox,top+ph2/2,poz,ps,ph2,ps,'gray');box(gray,pox,top+ph2/2,poz,ps,ph2,ps);
      if(rng()<0.5)spawnShard(pox,top+ph2+0.7,poz);
    }
    // маяк (цель) или чекпойнт
    if(t===TIERS-1){
      beacon={x:cx,y:top+1.6,z:cz};
      const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.28,0.28,3.2,16),purpleMat);
      pole.position.set(cx,top+1.6,cz);cityGroup.add(pole);
      const halo=new THREE.Mesh(new THREE.CylinderGeometry(0.9,0.9,42,16,1,true),
        new THREE.MeshBasicMaterial({color:PAL.purple,transparent:true,opacity:0.18,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
      halo.position.set(cx,top+21,cz);cityGroup.add(halo);
      const pl=new THREE.PointLight(PAL.purple,80,30);pl.position.set(cx,top+2.4,cz);cityGroup.add(pl);
      addSolid(cx,top+0.08,cz,2.2,0.16,2.2,'purple');
    }else if(t%2===1){
      const m=new THREE.Mesh(new THREE.CylinderGeometry(0.95,0.95,0.18,24),greenMat.clone());
      m.position.set(cx,top+0.09,cz);cityGroup.add(m);
      pads.push({x:cx,y:top+0.09,z:cz,active:false,mesh:m});
      addSolid(cx,top+0.09,cz,1.9,0.18,1.9,'green');
    }
    if(rng()<0.6)spawnShard(cx+(rng()-0.5)*tw*0.5,top+0.9,cz+(rng()-0.5)*tw*0.5);
    if(t===0)spawnYaw=Math.atan2(-cx,-cz);
    prevC={x:cx,z:cz};prevHalf=tw/2;prevTop=top;
  }
  // дальний скайлайн (декор)
  for(let i=0;i<14;i++){
    const a=rng()*Math.PI*2,d=80+rng()*85;
    const sx2=20+rng()*24,sz2=20+rng()*24,h2=55+rng()*95;
    const x0=Math.cos(a)*d,z0=Math.sin(a)*d;
    addSolid(x0,-20+h2/2,z0,sx2,h2,sz2,'gray');box(gray,x0,-20+h2/2,z0,sx2,h2,sz2);
  }
  buildInstanced(gray,grayMat);
  buildInstanced(orange,orangeMat);
}

/* ---------- player / state ---------- */
const player={
  pos:new THREE.Vector3(0,0.2,0),vel:new THREE.Vector3(),
  r:0.3,h:1.8,grounded:false,coyote:0,jumpBuf:0,
  sliding:false,slideBoostReady:true,vaultCd:0,wallKickCd:0,rollT:0,
  flow:0,flowStage:0,redline:false,
  rt:100,rtOn:false,
  maxH:0,dead:false,won:false,
  hang:null,mantling:null,wallrun:null,climb:null,
};
const hands=[
  {st:10,grip:false,want:false,lock:0,side:-1,group:null,mat:null,gripK:0},
  {st:10,grip:false,want:false,lock:0,side:1,group:null,mat:null,gripK:0},
];
const flood={n:new THREE.Vector3(0,0.7,-0.7).normalize(),p:new THREE.Vector3(0,-10,10),t:new THREE.Vector3(1,0,0),pause:3.5};
let floodDistNow=14;
let tier=0,started=false,paused=false,lockMode=true,everLocked=false;
let runMarks=0,runStartTime=0,toastT=0;
const tut={hang:false};
const meta={marks:0,runs:0,best:0,bestTimes:{}};
try{Object.assign(meta,JSON.parse(localStorage.getItem('redline_meta')||'{}'));}catch(e){}
if(!meta.bestTimes||typeof meta.bestTimes!=='object')meta.bestTimes={};
function saveMeta(){try{localStorage.setItem('redline_meta',JSON.stringify(meta));}catch(e){}}
/* VHOLUME: таймер забега, рекорды по сидам и призрак лучшего прохождения */
let runTime=0,currentSeed=0,ghostData=null,ghostRec=[],ghostSplits=[],ghostRecT=0,ghostIdx=0;
function fmtTime(t){const m=Math.floor(t/60),sv=t-m*60;return m+':'+sv.toFixed(1).padStart(4,'0');}
const ghostMesh=new THREE.Mesh(new THREE.CapsuleGeometry(0.35,1.1,4,10),
  new THREE.MeshLambertMaterial({color:0xa44bff,transparent:true,opacity:0.45,emissive:0xa44bff,emissiveIntensity:0.6}));
ghostMesh.visible=false;scene.add(ghostMesh);

const look={yaw:0,pitch:0,roll:0,bob:0};
const _v=new THREE.Vector3();
let shake=0;

/* ---------- hands viewmodel (диэгетичный HUD: цвет рук = выносливость) ---------- */
function buildHands(){
  for(const h of hands){
    const g=new THREE.Group();
    const mat=new THREE.MeshLambertMaterial({color:0xd8cfc4});
    const fist=new THREE.Mesh(new THREE.BoxGeometry(0.09,0.2,0.24),mat);
    const fore=new THREE.Mesh(new THREE.BoxGeometry(0.075,0.075,0.26),mat);
    fore.position.set(0,-0.05,0.22);
    const fgrp=new THREE.Group();fgrp.position.set(0,0.03,-0.12);
    for(let fi=0;fi<4;fi++){
      const fg=new THREE.Mesh(new THREE.BoxGeometry(0.018,0.085,0.02),mat);
      fg.position.set(-0.032+fi*0.021,0.04,0);
      fgrp.add(fg);
    }
    g.add(fist,fore,fgrp);
    h.fingers=fgrp;
    g.position.set(h.side*0.26,-0.36,-0.5);
    g.rotation.set(-0.5,h.side*0.18,h.side*0.06);
    camera.add(g);
    h.group=g;h.mat=mat;
  }
}
buildHands();

/* ---------- звук (синтез, без ассетов) ---------- */
let AC=null,muted=false;
function sfxInit(){
  if(AC)return;
  try{AC=new (window.AudioContext||window.webkitAudioContext)();}catch(e){}
}
addEventListener('pointerdown',sfxInit);
function thud(vol,freq,dur){
  if(!AC||muted)return;
  try{
    const t=AC.currentTime;
    const o=AC.createOscillator(),gn=AC.createGain();
    o.type='sine';o.frequency.setValueAtTime(freq,t);
    o.frequency.exponentialRampToValueAtTime(Math.max(30,freq*0.4),t+dur);
    gn.gain.setValueAtTime(vol,t);gn.gain.exponentialRampToValueAtTime(0.001,t+dur);
    o.connect(gn).connect(AC.destination);o.start(t);o.stop(t+dur+0.02);
  }catch(e){}
}
function noiseHit(vol,dur){
  if(!AC||muted)return;
  try{
    const t=AC.currentTime,len=Math.max(1,Math.floor(AC.sampleRate*dur));
    const buf=AC.createBuffer(1,len,AC.sampleRate),d=buf.getChannelData(0);
    for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*(1-i/len);
    const src=AC.createBufferSource();src.buffer=buf;
    const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=900;
    const gn=AC.createGain();gn.gain.value=vol;
    src.connect(f).connect(gn).connect(AC.destination);src.start(t);
  }catch(e){}
}

/* ---------- input ---------- */
const keys={};
const flags={mantle:false,drop:false};
let lastKey='',mouseMoves=0;
addEventListener('keydown',e=>{
  lastKey=e.code;
  if(['Space','KeyW','KeyA','KeyS','KeyD','KeyQ','KeyR','ShiftLeft','ShiftRight'].includes(e.code))e.preventDefault();
  if(e.repeat)return;
  keys[e.code]=true;
  if(e.code==='KeyM')muted=!muted;
  if(e.code==='Space')player.jumpBuf=0.14;
  if(e.code==='KeyW')flags.mantle=true;
  if(e.code==='KeyS')flags.drop=true;
  if(e.code==='KeyR')restart();
  if(e.code==='KeyT')restartSame();
  if(e.code==='Escape'&&!lockMode&&started&&!player.dead&&!player.won)togglePause();
});
addEventListener('keyup',e=>{keys[e.code]=false;});
addEventListener('contextmenu',e=>e.preventDefault());
addEventListener('mousedown',e=>{
  if(!started||paused||player.dead||player.won)return;
  // клик по игре без захвата = повторная попытка (не чаще раза в 1.6с,
  // иначе клики бесконечно продлевают «запрос» и не доходят до игры)
  if(lockMode&&document.pointerLockElement!==canvas){
    if(performance.now()-lockRequestedAt>1600)tryLock();
    return;
  }
  if(e.button===0)hands[0].want=true;
  if(e.button===2)hands[1].want=true;
});
addEventListener('mouseup',e=>{
  if(e.button===0)hands[0].want=false;
  if(e.button===2)hands[1].want=false;
});
addEventListener('mousemove',e=>{
  mouseMoves++;
  if(!started||paused||player.dead)return;
  const locked=document.pointerLockElement===canvas;
  if(!locked&&lockMode)return;
  look.yaw-=e.movementX*0.0022;
  look.pitch=clamp(look.pitch-e.movementY*0.0022,-1.5,1.5);
});
addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
});

/* ---------- pointer lock ---------- */
let lockRequestedAt=0;
function tryLock(){
  lockRequestedAt=performance.now();
  try{
    const p=canvas.requestPointerLock&&canvas.requestPointerLock();
    if(p&&p.catch)p.catch(()=>lockFail());
  }catch(e){lockFail();}
}
function lockFail(){
  if(everLocked)return;
  lockMode=false;
  toast('РЕЖИМ БЕЗ ЗАХВАТА КУРСОРА','камера следует за мышью — играй как есть');
}
document.addEventListener('pointerlockerror',lockFail);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&started&&!paused&&!player.dead&&!player.won){paused=true;showPause();}
});
addEventListener('blur',()=>{
  // фокус ушёл из окна/iframe — ставим на паузу, иначе Наводнение съест игрока незаметно
  if(started&&!paused&&!player.dead&&!player.won){paused=true;showPause();}
});
document.addEventListener('pointerlockchange',()=>{
  const locked=document.pointerLockElement===canvas;
  if(locked){everLocked=true;paused=false;hideOverlays();}
  else if(started&&!player.dead&&!player.won){paused=true;showPause();}
});

/* ---------- overlays / flow of runs ---------- */
function hideOverlays(){for(const id of ['start','death','win'])el(id).classList.add('hidden');}
function showPause(){
  hands.forEach(h=>h.want=false);
  el('start').classList.remove('hidden');
  el('goLbl').textContent='▶ КЛИК — ПРОДОЛЖИТЬ';
}
el('start').addEventListener('click',()=>{
  if(!started)begin();else resume();
});
el('death').addEventListener('click',()=>restart());
el('win').addEventListener('click',()=>restart());
function begin(){
  started=true;paused=false;runStartTime=performance.now();
  sfxInit();if(AC&&AC.state==='suspended')AC.resume();
  try{window.focus();}catch(e){}
  tryLock();hideOverlays();
  toast('СМОТРИ НА СТЕНУ И ДЕРЖИ ЛКМ/ПКМ','рука сама схватит холд под прицелом · W тянет тело вверх');
}
function resume(){paused=false;hideOverlays();if(lockMode)tryLock();}
function togglePause(){if(paused)resume();else{paused=true;showPause();}}
function restartSame(){
  if(started&&!player.dead&&!player.won){meta.runs++;meta.marks+=runMarks;saveMeta();}
  startRun(currentSeed);
  if(!started){el('start').classList.remove('hidden');return;}
  if(lockMode&&document.pointerLockElement!==canvas)tryLock();
}
function restart(){
  if(started&&!player.dead&&!player.won){meta.runs++;meta.marks+=runMarks;saveMeta();}
  startRun((Math.random()*1e9)|0);
  if(!started){el('start').classList.remove('hidden');return;}
  if(lockMode&&document.pointerLockElement!==canvas)tryLock();
}
function statsHTML(){
  const t=runTime;
  return `высота: <b>${Math.round(player.maxH)} м</b> · район: <b>${tier+1}/${TIERS}</b><br>`+
    `метки за забег: <b style="color:var(--yellow)">+${runMarks}</b> · всего: <b style="color:var(--purple)">◆ ${meta.marks}</b><br>`+
    `время: <b>${fmtTime(t)}</b> · рекорд сида: <b>${meta.bestTimes[currentSeed]?fmtTime(meta.bestTimes[currentSeed]):'—'}</b> · забегов: <b>${meta.runs}</b> · рекорд высоты: <b>${meta.best} м</b>`;
}
function die(){
  if(player.dead)return;
  player.dead=true;
  hands.forEach(h=>{h.grip=false;h.want=false;});
  meta.runs++;meta.marks+=runMarks;meta.best=Math.max(meta.best,Math.round(player.maxH));saveMeta();
  el('deathStats').innerHTML=statsHTML();
  if(document.pointerLockElement===canvas)document.exitPointerLock();
  setTimeout(()=>{if(player.dead)el('death').classList.remove('hidden');},1100);
}
function winRun(){
  if(player.won)return;
  player.won=true;
  { // призрак рекорда этого сида (VHOLUME)
    const prev=meta.bestTimes[currentSeed];
    if(!prev||runTime<prev){
      meta.bestTimes[currentSeed]=+runTime.toFixed(2);
      try{localStorage.setItem('redline_ghost_'+currentSeed,JSON.stringify({seed:currentSeed,time:+runTime.toFixed(2),points:ghostRec,splits:ghostSplits}));}catch(e){}
    }
    saveMeta();
  }
  hands.forEach(h=>{h.grip=false;h.want=false;});
  meta.runs++;meta.marks+=runMarks;meta.best=Math.max(meta.best,Math.round(player.maxH));saveMeta();
  el('winStats').innerHTML=statsHTML();
  if(document.pointerLockElement===canvas)document.exitPointerLock();
  setTimeout(()=>{if(player.won)el('win').classList.remove('hidden');},900);
}
function startRun(seed){
  genCity(seed);
  currentSeed=seed;runTime=0;ghostRec=[];ghostSplits=[];ghostRecT=0;ghostIdx=0;ghostData=null;
  try{const g=JSON.parse(localStorage.getItem('redline_ghost_'+seed)||'null');if(g&&g.points&&g.points.length)ghostData=g;}catch(e){}
  runMarks=0;
  player.pos.set(0,0.2,0);player.vel.set(0,0,0);
  player.h=1.8;player.sliding=false;player.grounded=true;player.coyote=0;player.jumpBuf=0;player.vaultCd=0;
  player.flow=0;player.flowStage=0;player.redline=false;
  player.rt=100;player.rtOn=false;
  player.maxH=0;player.dead=false;player.won=false;
  player.hang=null;player.mantling=null;player.wallrun=null;
  idleT=0;idleHinted=false;frame._errShown=false;
  hands.forEach(h=>{h.st=10;h.grip=false;h.want=false;h.lock=0;});
  { // диагональ: нормаль — от спавна к маяку и вверх; плоскость ползёт снизу-сзади к финишу
    let ax=beacon?beacon.x:0,az=beacon?beacon.z:-10;
    const al=Math.hypot(ax,az)||1;ax/=al;az/=al;
    flood.n.set(ax*0.85,0.75,az*0.85).normalize();
    flood.t.set(0,1,0).addScaledVector(flood.n,-flood.n.y).normalize();
    flood.p.set(-flood.n.x*14,-flood.n.y*14,-flood.n.z*14);
    flood.pause=3.5;floodDistNow=14;
  }
  tier=0;applyDistrict(0,true);
  look.yaw=spawnYaw;look.pitch=0;look.roll=0;look.bob=0;
  el('seed').textContent=`СИД #${String(seed%100000).padStart(5,'0')} · ЗАБЕГ №${meta.runs+1}${ghostData?' · ◎ ПРИЗРАК '+fmtTime(ghostData.time):''}`;
  // при загрузке (старт ещё не начат) меню должно ОСТАТЬСЯ видимым;
  // скрываем оверлеи только при рестарте внутри игры
  if(started)hideOverlays();else el('start').classList.remove('hidden');
}

/* ---------- toast ---------- */
function toast(main,sub=''){
  el('toast').innerHTML=main+(sub?`<br><span class="sub">${sub}</span>`:'');
  el('toast').style.opacity=1;toastT=2.6;
}
function pulseMarks(){
  const m=el('marksVal');m.style.color='#fff';
  setTimeout(()=>m.style.color='',200);
}

/* ---------- districts (§4: нейтральные вариации фона) ---------- */
const bgCur=new THREE.Color(DISTRICTS[0][1]),bgTgt=new THREE.Color(DISTRICTS[0][1]);
const grayCur=new THREE.Color(0xcfd4d9),grayTgt=new THREE.Color(0xcfd4d9);
function applyDistrict(i,instant=false){
  const [name,hex]=DISTRICTS[i];
  bgTgt.setHex(hex);
  grayTgt.setHex(hex).multiplyScalar(0.93);
  el('district').textContent=`РАЙОН ${i+1} · ${name}`;
  if(instant){bgCur.copy(bgTgt);grayCur.copy(grayTgt);}
}

/* ---------- physics helpers ---------- */
function overlap(px,py,pz,h,b){
  return px+player.r>b.minx&&px-player.r<b.maxx&&py+h>b.miny&&py<b.maxy&&pz+player.r>b.minz&&pz-player.r<b.maxz;
}
function collideAxis(axis){
  const p=player.pos,h=player.h;
  for(const b of solids){
    if(b.bar)continue; // перекладина — не пол/стена для корпуса, только для рук
    if(player.climb){
      const cb=player.climb.box;
      const attached=b!==cb&&b.minx<cb.maxx+0.55&&b.maxx>cb.minx-0.55&&b.minz<cb.maxz+0.55&&b.maxz>cb.minz-0.55&&b.miny<cb.maxy&&b.maxy>cb.miny;
      if(attached||(b.maxy-b.miny)<0.5)continue; // фасадная мебель (полосы/уступы) не блокирует взбегание
    }
    if(!overlap(p.x,p.y,p.z,h,b))continue;
    if(axis===1){
      if(player.vel.y<=0){p.y=b.maxy;player.vel.y=0;player.grounded=true;}
      else{p.y=b.miny-h;player.vel.y=0;}
    }else if(axis===0){
      if(player.vel.x>0)p.x=b.minx-player.r-0.001;else p.x=b.maxx+player.r+0.001;
      player.vel.x=0;
    }else{
      if(player.vel.z>0)p.z=b.minz-player.r-0.001;else p.z=b.maxz+player.r+0.001;
      player.vel.z=0;
    }
  }
}
function findWall(dx,dz){
  const p=player.pos,r=player.r,ext=0.35;
  const minx=p.x-r+(dx<0?dx*ext:0),maxx=p.x+r+(dx>0?dx*ext:0);
  const minz=p.z-r+(dz<0?dz*ext:0),maxz=p.z+r+(dz>0?dz*ext:0);
  let best=null;
  for(const b of solids){
    if(b.bar||(b.cat!=='gray'&&b.cat!=='orange'))continue;
    if(b.maxy<p.y+0.8||b.miny>p.y+1.7)continue;
    if(maxx>b.minx&&minx<b.maxx&&maxz>b.minz&&minz<b.maxz){
      const pen=Math.min(maxx-b.minx,b.maxx-minx,maxz-b.minz,b.maxz-minz);
      if(!best||pen>best.pen){
        const nx=Math.abs(dx)>Math.abs(dz)?-Math.sign(dx)||-1:0;
        const nz=nx===0?-Math.sign(dz)||-1:0;
        best={nx,nz,pen,box:b};
      }
    }
  }
  return best;
}
function clampInset(v,lo,hi,i){const a=lo+i,c=hi-i;return a>c?(lo+hi)/2:clamp(v,a,c);}

/* ---------- grab / hang (хват двумя руками, §5.3) ---------- */
function boxDist(px,py,pz,b){
  const dx=Math.max(b.minx-px,0,px-b.maxx),dy=Math.max(b.miny-py,0,py-b.maxy),dz=Math.max(b.minz-pz,0,pz-b.maxz);
  return Math.hypot(dx,dy,dz);
}
function findGrab(px,py,pz){
  let best=null,bd=1e9;
  for(const b of solids){
    if(b.maxy<1.0)continue; // пол/земля не хватается — всё остальное как в WK
    if(player.grounded&&b.maxy<player.pos.y+1.15)continue;
    if(px>b.minx-0.55&&px<b.maxx+0.55&&py>b.miny-0.55&&py<b.maxy+0.55&&pz>b.minz-0.55&&pz<b.maxz+0.55){
      const d=boxDist(px,py,pz,b); // ближайший блок к кисти, а не к его центру
      if(d<bd){bd=d;best=b;}
    }
  }
  return best?{box:best}:null;
}
function anchorOnBox(b,px,py,pz){
  // WK: якорь — ближайшая грань к точке кисти; нормаль — в сторону игрока.
  // Игрок НЕ телепортируется: смещение pos-якорь запоминается и сохраняется.
  const ex=0.6;
  const cx=clamp(px,b.minx,b.maxx),cy=clamp(py,b.miny,b.maxy),cz=clamp(pz,b.minz,b.maxz);
  const inY=py>b.miny-ex&&py<b.maxy+ex,inX=px>b.minx-ex&&px<b.maxx+ex,inZ=pz>b.minz-ex&&pz<b.maxz+ex;
  const cands=[];
  if(inY&&inZ)cands.push({d:Math.abs(px-b.maxx),p:new THREE.Vector3(b.maxx,cy,cz),nx:1,nz:0});
  if(inY&&inZ)cands.push({d:Math.abs(px-b.minx),p:new THREE.Vector3(b.minx,cy,cz),nx:-1,nz:0});
  if(inY&&inX)cands.push({d:Math.abs(pz-b.maxz),p:new THREE.Vector3(cx,cy,b.maxz),nx:0,nz:1});
  if(inY&&inX)cands.push({d:Math.abs(pz-b.minz),p:new THREE.Vector3(cx,cy,b.minz),nx:0,nz:-1});
  if(inX&&inZ)cands.push({d:Math.abs(py-b.maxy),p:new THREE.Vector3(cx,b.maxy,cz),nx:0,nz:0,top:true});
  cands.sort((a,b2)=>a.d-b2.d);
  const a=cands[0]||{p:new THREE.Vector3(cx,cy,cz),nx:1,nz:0};
  if(!a.top){
    const dx=player.pos.x-a.p.x,dz=player.pos.z-a.p.z;
    if(Math.abs(dx)>=Math.abs(dz)){a.nx=Math.sign(dx)||a.nx;a.nz=0;}
    else{a.nz=Math.sign(dz)||a.nz;a.nx=0;}
  }
  a.box=b;a.topY=b.maxy;a.bar=!!b.bar;
  a.atTop=!!a.top||a.p.y>=b.maxy-0.35;
  return a;
}
function rayHit(ox,oy,oz,dx,dy,dz,maxD){
  // ближайшая грань по лучу прицела (slab-тест по AABB)
  let best=null,bt=maxD;
  for(const b of solids){
    if(b.maxy<1.0)continue;
    let tmin=0,tmax=maxD,ok=true;
    const axes=[[ox,dx,b.minx,b.maxx],[oy,dy,b.miny,b.maxy],[oz,dz,b.minz,b.maxz]];
    for(const [o,d,lo,hi] of axes){
      if(Math.abs(d)<1e-9){if(o<lo||o>hi){ok=false;break;}continue;}
      let t1=(lo-o)/d,t2=(hi-o)/d;
      if(t1>t2){const tmp=t1;t1=t2;t2=tmp;}
      if(t1>tmin)tmin=t1;
      if(t2<tmax)tmax=t2;
      if(tmin>tmax){ok=false;break;}
    }
    if(ok&&tmin>=0.05&&tmin<bt){bt=tmin;best=b;}
  }
  return best?{box:best,x:ox+dx*bt,y:oy+dy*bt,z:oz+dz*bt,t:bt}:null;
}
function tryGrab(){
  // WK: кнопка «готовит» руку; рука сама хватает холд, который проходит
  // под прицелом в радиусе вытянутой руки (лучи глаз ± смещение кистей)
  const cp=Math.cos(look.pitch);
  const dx=-Math.sin(look.yaw)*cp,dy=Math.sin(look.pitch),dz=-Math.cos(look.yaw)*cp;
  const rX=Math.cos(look.yaw),rZ=-Math.sin(look.yaw);
  const ex=player.pos.x,ey=player.pos.y+1.62,ez=player.pos.z;
  for(let i=0;i<2;i++){
    const h=hands[i];
    if(!h.want||h.grip||h.lock>0)continue;
    const hit=rayHit(ex+rX*h.side*0.2,ey-0.08,ez+rZ*h.side*0.2,dx,dy,dz,2.6);
    if(hit&&!(player.grounded&&hit.box.maxy<player.pos.y+1.15))
      engageHand(i,hit.box,hit.x,hit.y,hit.z);
  }
}
function engageHand(i,b,px,py,pz){
  const h=hands[i];
  const a=anchorOnBox(b,px,py,pz);
  h.anchor=a;h.grip=true;
  h.off=player.pos.clone().sub(a.p); // запоминаем смещение — игрок остаётся как был
  if(!player.hang){player.hang={nx:a.nx,nz:a.nz};if(!a.bar)player.vel.set(0,0,0);} // перекладина сохраняет инерцию входа
  if(a.bar)a.swingL=clamp(player.pos.distanceTo(a.p),0.9,2.3);
  player.grounded=false;player.wallrun=null;player.climb=null;player.sliding=false;player.h=1.8;
  flags.mantle=false;
  addFlow(1);
  noiseHit(0.5,0.07);thud(0.22,110,0.12);shake=Math.min(1,shake+0.45);
  if(!tut.hang){tut.hang=true;toast('W — ТЕЛО ВВЕРХ К ХОЛДУ · S — ВНИЗ','Space — grab-jump вверх · отпустил кнопку — отпустил руку');}
}
function resolvePenetration(){
  const p=player.pos,r=player.r,h=player.h;
  for(let iter=0;iter<2;iter++)for(const b of solids){if(b.bar)continue;
    if(p.x+r<=b.minx||p.x-r>=b.maxx||p.y+h<=b.miny||p.y>=b.maxy||p.z+r<=b.minz||p.z-r>=b.maxz)continue;
    const pens=[
      {v:(p.x+r)-b.minx,f:()=>p.x=b.minx-r-0.001},
      {v:b.maxx-(p.x-r),f:()=>p.x=b.maxx+r+0.001},
      {v:(p.z+r)-b.minz,f:()=>p.z=b.minz-r-0.001},
      {v:b.maxz-(p.z-r),f:()=>p.z=b.maxz+r+0.001},
    ];
    const upPen=b.maxy-p.y;
    if(upPen<0.35)pens.push({v:upPen,f:()=>p.y=b.maxy});
    pens.sort((a,b2)=>a.v-b2.v)[0].f();
  }
}
function detachHandsOnly(){for(const h of hands){h.grip=false;h.anchor=null;}}
function detachHang(voluntary,keepVel){
  const hg=player.hang;if(!hg)return;
  detachHandsOnly();
  // добровольный сброс (S): блокируем мгновенный повторный хват зажатой кнопкой,
  // иначе tryGrab в следующем подшаге схватится снова — S не будет отпускать
  if(voluntary)for(const h of hands)h.lock=Math.max(h.lock,0.4);
  player.hang=null;
  if(!keepVel)player.vel.set((hg.nx||0)*0.5,-1.2,(hg.nz||0)*0.5); // keepVel: отрыв со swing — полёт по инерции
}
function startMantle(h){
  const a=h.anchor,b=a.box;
  const to=new THREE.Vector3(clampInset(a.p.x,b.minx,b.maxx,0.42),b.maxy+0.02,clampInset(a.p.z,b.minz,b.maxz,0.42));
  const both=hands[0].grip&&hands[1].grip;
  player.mantling={from:player.pos.clone(),to,t:0,dur:both?0.16:0.24};
  detachHandsOnly();
  player.hang=null;
}
function hangUpdate(dt){
  // отпущенная кнопка = отпущенная рука (как в WK)
  const wasSwing=hands.some(h=>h.grip&&h.anchor&&h.anchor.bar);
  for(const h of hands)if(h.grip&&!h.want){h.grip=false;h.anchor=null;noiseHit(0.12,0.03);}
  tryGrab(); // готовые руки сами хватают холды под прицелом — и в полёте, и в подвисе
  let actives=hands.filter(h=>h.grip&&h.anchor);
  if(!actives.length){detachHang(false,wasSwing);return;} // срыв с перекладины = полёт по инерции
  const hg=player.hang;hg.nx=actives[0].anchor.nx;hg.nz=actives[0].anchor.nz;
  const iz=(keys.KeyW?1:0)-(keys.KeyS?1:0);
  const ix=(keys.KeyD?1:0)-(keys.KeyA?1:0);
  // WK-стамины: 1/с суммарно на используемые руки (при двух — по 0.5 каждой)
  const drain=(actives.length===2?0.5:1.0)*dt*(player.redline?0.8:1);
  for(const h of actives){
    h.st-=drain;
    if(h.st<=0){h.st=0;h.grip=false;h.anchor=null;h.lock=1.0;}
  }
  actives=hands.filter(h=>h.grip&&h.anchor);
  if(!actives.length){detachHang(false);return;}
  flags.mantle=false;flags.drop=false;
  // рука у верхней грани + тело подтянулось вплотную + W = залезание наверх
  if(keys.KeyW){
    const th=actives.find(h=>h.anchor.atTop&&player.pos.distanceTo(h.anchor.p)<1.25);
    if(th){startMantle(th);return;}
  }
  // grab-jump (Space): отпустить руки и прыгнуть вверх к следующему холду;
  // цена — 1 стамины суммарно на использованные руки, рука блокируется на 0.25с
  if(player.jumpBuf>0){
    player.jumpBuf=0;
    const used=actives.slice();
    const swinging=used.some(h=>h.anchor.bar);
    const cost=1/used.length;
    let nx=0,nz=0;for(const h of used){nx+=h.anchor.nx;nz+=h.anchor.nz;}
    detachHandsOnly();player.hang=null;
    for(const h of used){h.st=Math.max(0,h.st-cost);h.lock=h.st<=0?1.0:0.25;}
    if(swinging){player.vel.y+=2.5;const sh6=Math.hypot(player.vel.x,player.vel.z);if(sh6>2){const ns6=Math.min(22,sh6*1.18+0.8);player.vel.x*=ns6/sh6;player.vel.z*=ns6/sh6;}} // отрыв с раскачки: дуга + рывок
    else{const nl=Math.hypot(nx,nz)||1;player.vel.set(nx/nl*1.0,10.2,nz/nl*1.0);}
    addFlow(7);
    return;
  }
  // swing-перекладина: тело качается маятником вокруг неподвижного бара
  if(actives.some(h=>h.anchor.bar)){swingUpdate(dt,actives);return;}
  if(iz||ix)addFlow(3*dt);
  // WK leverage: WASD двигает ТЕЛО вокруг неподвижных холдов (в радиусе вытянутой руки)
  const fwdX=-Math.sin(look.yaw),fwdZ=-Math.cos(look.yaw);
  const rX=Math.cos(look.yaw),rZ=-Math.sin(look.yaw);
  const des=new THREE.Vector3(),cen=new THREE.Vector3();
  for(const h of actives){
    des.x+=h.anchor.p.x+h.off.x;des.y+=h.anchor.p.y+h.off.y;des.z+=h.anchor.p.z+h.off.z;
    cen.x+=h.anchor.p.x;cen.y+=h.anchor.p.y;cen.z+=h.anchor.p.z;
  }
  des.multiplyScalar(1/actives.length);cen.multiplyScalar(1/actives.length);
  const homeDist=Math.hypot(des.x-cen.x,des.y-cen.y,des.z-cen.z); // дом уже мог быть далеко — его не трогаем
  // рычаг ограничиваем смещением от «дома», а НЕ сферой вокруг холда —
  // иначе хват далёкого холда резко тянул тело к стене (выброс сквозь текстуры)
  let ox=rX*ix*0.95+fwdX*iz*0.55,oy=iz*0.9,oz=rZ*ix*0.95+fwdZ*iz*0.55;
  const ol=Math.hypot(ox,oy,oz);
  if(ol>1.35){ox*=1.35/ol;oy*=1.35/ol;oz*=1.35/ol;}
  des.x+=ox;des.y+=oy;des.z+=oz;
  const vx=des.x-cen.x,vy=des.y-cen.y,vz=des.z-cen.z;
  const vl=Math.hypot(vx,vy,vz),maxR=Math.max(3.1,homeDist+0.35); // страховка растяжения, но никогда ближе дома
  if(vl>maxR){des.x=cen.x+vx/vl*maxR;des.y=cen.y+vy/vl*maxR;des.z=cen.z+vz/vl*maxR;}
  player.pos.lerp(des,1-Math.exp(-14*dt));
  resolvePenetration(); // в подвисе физики нет — тело само выходит из геометрии
  player.vel.set(0,0,0);
}

function swingUpdate(dt,actives){
  const a=actives.find(h=>h.anchor.bar).anchor;
  if(!a.swingL)a.swingL=clamp(player.pos.distanceTo(a.p),0.9,2.3);
  const iz=(keys.KeyW?1:0)-(keys.KeyS?1:0);
  const ix=(keys.KeyD?1:0)-(keys.KeyA?1:0);
  const fwdX=-Math.sin(look.yaw),fwdZ=-Math.cos(look.yaw);
  const rX=Math.cos(look.yaw),rZ=-Math.sin(look.yaw);
  player.vel.x+=rX*ix*9*dt+fwdX*iz*7*dt;
  player.vel.z+=rZ*ix*9*dt+fwdZ*iz*7*dt;
  player.vel.y-=24*dt;
  player.pos.addScaledVector(player.vel,dt);
  const dx=player.pos.x-a.p.x,dy=player.pos.y-a.p.y,dz=player.pos.z-a.p.z;
  const dist=Math.hypot(dx,dy,dz);
  if(dist>a.swingL&&dist>1e-4){
    const s=a.swingL/dist;
    player.pos.set(a.p.x+dx*s,a.p.y+dy*s,a.p.z+dz*s);
    const vr=(player.vel.x*dx+player.vel.y*dy+player.vel.z*dz)/dist;
    if(vr>0){player.vel.x-=dx/dist*vr;player.vel.y-=dy/dist*vr;player.vel.z-=dz/dist*vr;}
  }
  resolvePenetration();
}

/* ---------- wall-run ---------- */
function updateClimb(dt){
  // взбегание: скорость подъёма задана входной скоростью и тает; чем быстрее влетел — тем выше
  const cl=player.climb,b=cl.box;
  cl.speed-=2.4*dt;
  const topReach=player.pos.y+1.55>=b.maxy;
  if(topReach&&cl.speed>=1.1){
    player.mantling={from:player.pos.clone(),
      to:new THREE.Vector3(clampInset(player.pos.x,b.minx,b.maxx,0.42),b.maxy+0.02,clampInset(player.pos.z,b.minz,b.maxz,0.42)),
      t:0,dur:0.18};
    addFlow(4);shake=Math.min(1,shake+0.3);
    player.climb=null;look.rollT=0;
    return;
  }
  if(cl.speed<1.1||!keys.KeyW){player.climb=null;look.rollT=0;return;}
  if(cl.nx>0)player.pos.x=b.maxx+player.r+0.02;else if(cl.nx<0)player.pos.x=b.minx-player.r-0.02;
  if(cl.nz>0)player.pos.z=b.maxz+player.r+0.02;else if(cl.nz<0)player.pos.z=b.minz-player.r-0.02;
  player.vel.y=cl.speed;
  player.vel.x=cl.nx*0.6;player.vel.z=cl.nz*0.6;
  const inp=(keys.KeyD?1:0)-(keys.KeyA?1:0);
  if(inp){
    const rX=Math.cos(look.yaw),rZ=-Math.sin(look.yaw);
    if(cl.nx!==0)player.pos.z=clampInset(player.pos.z+inp*(Math.sign(rZ)||1)*3.2*dt,b.minz,b.maxz,0.3);
    else player.pos.x=clampInset(player.pos.x+inp*(Math.sign(rX)||1)*3.2*dt,b.minx,b.maxx,0.3);
  }
  player.grounded=false;
  look.rollT=(cl.nx*Math.cos(look.yaw)-cl.nz*Math.sin(look.yaw))>0?-0.22:0.22;
  addFlow(6*dt);
}
function updateWallrun(dt){
  const fwdX=-Math.sin(look.yaw),fwdZ=-Math.cos(look.yaw);
  if(player.climb){updateClimb(dt);return;}
  if(!player.grounded&&keys.KeyW&&player.vel.y<4&&!player.wallrun){
    const hspNow=Math.hypot(player.vel.x,player.vel.z);
    if(hspNow>=6.5){
      const hit=findWall(fwdX,fwdZ);
      if(hit&&hit.box){
        player.climb={box:hit.box,nx:hit.nx,nz:hit.nz,speed:Math.min(7.4,2.2+hspNow*0.45)};
        addFlow(2);noiseHit(0.3,0.06);shake=Math.min(1,shake+0.25);
        updateClimb(dt);
        return;
      }
    }
  }
  const rX=Math.cos(look.yaw),rZ=-Math.sin(look.yaw);
  const hsp=Math.hypot(player.vel.x,player.vel.z);
  const fwd=keys.KeyW;
  if(player.wallrun){
    const wr=player.wallrun;
    wr.t-=dt;
    const still=findWall(-wr.nx,-wr.nz);
    if(wr.t<=0||!still||!fwd||hsp<3.5||player.grounded){
      player.wallrun=null;look.rollT=0;return;
    }
    let tx=0,tz=0;
    if(wr.nx!==0){const s=player.vel.z!==0?Math.sign(player.vel.z):(fwdZ>0?1:-1);tz=s;}
    else{const s=player.vel.x!==0?Math.sign(player.vel.x):(fwdX>0?1:-1);tx=s;}
    wr.tx=tx;wr.tz=tz;
    const sp=Math.max(hsp,7.6*(1+player.flow/100*0.22));
    player.vel.x=tx*sp-wr.nx*0.35;
    player.vel.z=tz*sp-wr.nz*0.35;
    player.grounded=false;
    look.rollT=(wr.nx*rX+wr.nz*rZ)>0?-0.2:0.2;
  }else if(!player.grounded&&fwd&&hsp>4.5&&player.vel.y<3.5){
    for(const d of [[fwdX,fwdZ],[rX,rZ],[-rX,-rZ]]){
      const hit=findWall(d[0],d[1]);
      if(hit){
        player.wallrun={nx:hit.nx,nz:hit.nz,t:1.7,tx:0,tz:0};
        player.vel.y=Math.min(player.vel.y,1.2);
        break;
      }
    }
    look.rollT=0;
  }else{
    look.rollT=0;
  }
}

/* ---------- slide / vault ---------- */
function startSlide(){
  player.sliding=true;player.h=0.95;
  const hs=Math.hypot(player.vel.x,player.vel.z)||1;
  const bx=player.vel.x/hs,bz=player.vel.z/hs;
  const target=Math.min(20*(1+player.flow/100*0.15),hs+3.4);
  player.slideBoostReady=true;
  player.vel.x=bx*target;player.vel.z=bz*target;
  addFlow(3);
}
function startRoll(){
  shake=Math.min(1,shake+0.35);noiseHit(0.25,0.12);
  // ME-перекат: приземление с высоты на скорости сохраняет моментум
  player.sliding=true;player.h=0.95;player.rollT=0.38;player.slideBoostReady=true;
  player.vel.x*=1.04;player.vel.z*=1.04;
  addFlow(5);
}
function canStand(){
  const p=player.pos;
  for(const b of solids){
    if(b.bar)continue;
    if(p.x+player.r>b.minx&&p.x-player.r<b.maxx&&p.z+player.r>b.minz&&p.z-player.r<b.maxz&&
       p.y+1.8>b.miny+0.02&&p.y+0.95<b.maxy-0.02)return false;
  }
  return true;
}
function tryVault(wx,wz,hsp){
  const px=player.pos.x+wx*0.7,pz=player.pos.z+wz*0.7,py=player.pos.y;
  for(const b of solids){
    if(b.bar)continue;
    const top=b.maxy;
    if(top>py+0.3&&top<py+1.25&&px+player.r>b.minx&&px-player.r<b.maxx&&pz+player.r>b.minz&&pz-player.r<b.maxz){
      player.vel.y=7.2;
      player.vel.x=wx*Math.max(hsp,6.2);
      player.vel.z=wz*Math.max(hsp,6.2);
      player.grounded=false;player.vaultCd=0.55;addFlow(2);
      return;
    }
  }
}

/* ---------- Flow (§5.2) ---------- */
function addFlow(x){player.flow=clamp(player.flow+x,0,100);}
function flowTick(dt,hsp){
  if(player.wallrun)addFlow(9*dt);
  else if(player.sliding)addFlow(6*dt);
  else if(player.grounded){
    if(hsp>6)addFlow(5.5*dt);
    else if(hsp<2.5)player.flow=Math.max(0,player.flow-10*dt);
  }else player.flow=Math.max(0,player.flow-1.2*dt);
  const st=Math.min(4,Math.floor(player.flow/25));
  if(st>player.flowStage){
    const push=st===4?7:2.5;
    flood.p.x-=flood.n.x*push;flood.p.y-=flood.n.y*push;flood.p.z-=flood.n.z*push;flood.pause=Math.max(flood.pause,0.6);
    toast(st===4?'REDLINE':'ПОРОГ FLOW '+st*25,'наводнение отброшено на '+push+' м');
  }
  player.flowStage=st;
  player.redline=player.flow>=99;
}

/* ---------- physics step ---------- */
function physics(dt){
  if(player.mantling){
    const m=player.mantling;
    m.t+=dt;
    const k=smooth(clamp(m.t/m.dur,0,1));
    player.pos.lerpVectors(m.from,m.to,k);
    resolvePenetration();
    if(m.t>=m.dur){
      player.pos.copy(m.to);player.vel.set(0,0,0);
      player.grounded=true;player.mantling=null;addFlow(5);
    }
    return;
  }
  for(const h of hands){if(h.lock>0)h.lock-=dt;else if(!h.grip)h.st=Math.min(10,h.st+0.9*dt);}
  if(player.hang){hangUpdate(dt);return;}
  tryGrab();
  if(player.hang){player.vel.set(0,0,0);return;}
  updateWallrun(dt);
  const fwdX=-Math.sin(look.yaw),fwdZ=-Math.cos(look.yaw);
  const rX=Math.cos(look.yaw),rZ=-Math.sin(look.yaw);
  let wx=0,wz=0;
  if(keys.KeyW){wx+=fwdX;wz+=fwdZ;}
  if(keys.KeyS){wx-=fwdX;wz-=fwdZ;}
  if(keys.KeyD){wx+=rX;wz+=rZ;}
  if(keys.KeyA){wx-=rX;wz-=rZ;}
  const wl=Math.hypot(wx,wz);if(wl>0){wx/=wl;wz/=wl;}
  const hsp=Math.hypot(player.vel.x,player.vel.z);
  const maxS=9.5*(1+player.flow/100*0.22);
  const shift=keys.ShiftLeft||keys.ShiftRight;
  if(!player.sliding&&shift&&player.grounded&&hsp>5&&wl>0)startSlide();
  if(player.rollT>0)player.rollT-=dt;
  if(player.sliding&&!(player.rollT>0)&&(!shift||Math.hypot(player.vel.x,player.vel.z)<4.5)){
    if(canStand()){player.sliding=false;player.h=1.8;}
  }
  if(player.grounded){
    if(player.sliding){
      // VHOLUME: подкат хранит и наращивает скорость, а не гасит её
      player.vel.x+=wx*26*dt;player.vel.z+=wz*26*dt;
      const f=Math.max(0,1-0.45*dt);player.vel.x*=f;player.vel.z*=f;
      const hs3=Math.hypot(player.vel.x,player.vel.z),cap3=20*(1+player.flow/100*0.15);
      if(hs3>cap3){player.vel.x*=cap3/hs3;player.vel.z*=cap3/hs3;}
    }else if(wl>0){
      player.vel.x+=wx*46*dt;player.vel.z+=wz*46*dt;
      const hs2=Math.hypot(player.vel.x,player.vel.z);
      if(hs2>maxS){player.vel.x*=maxS/hs2;player.vel.z*=maxS/hs2;}
    }else{
      const f=Math.max(0,1-10*dt);player.vel.x*=f;player.vel.z*=f;
    }
  }else if(wl>0){
    // VHOLUME/Quake: воздух не создаёт скорость — докручивает проекцию на wishDir до нормы,
    // а на скорости поворачивает вектор к wishDir с сохранением модуля (руление)
    const cur=player.vel.x*wx+player.vel.z*wz;
    if(cur<maxS){
      const add=Math.min(maxS-cur,20*dt);
      player.vel.x+=wx*add;player.vel.z+=wz*add;
    }else{
      const hsA=Math.hypot(player.vel.x,player.vel.z),kk=Math.min(1,2.4*dt);
      player.vel.x+=(wx*hsA-player.vel.x)*kk;
      player.vel.z+=(wz*hsA-player.vel.z)*kk;
    }
  }
  if(player.climb){
    // vel.y ведёт updateClimb — гравитацию не применяем
  }else if(player.wallrun){
    player.vel.y=Math.max(player.vel.y-5*dt,-2.2);
    if(player.vel.y>1.4)player.vel.y=1.4;
  }else{
    player.vel.y-=24*dt;
    if(player.vel.y<-28)player.vel.y=-28;
  }
  player.jumpBuf-=dt;player.coyote-=dt;
  if(player.jumpBuf>0){
    if(player.climb){
      const cl=player.climb;
      const cd=player.vel.x*cl.nx+player.vel.z*cl.nz;
      player.vel.x=(player.vel.x-cl.nx*cd)+cl.nx*4.5;
      player.vel.z=(player.vel.z-cl.nz*cd)+cl.nz*4.5;
      player.vel.y=9.2;
      player.climb=null;look.rollT=0;addFlow(4);shake=Math.min(1,shake+0.3);noiseHit(0.3,0.06);
      player.grounded=false;player.coyote=0;player.jumpBuf=0;
    }else if(player.wallrun){
      const wr=player.wallrun;
      const sp=Math.min(22,Math.max(Math.hypot(player.vel.x,player.vel.z),7.5)+1.8);
      player.vel.x=(wr.tx||0)*sp+wr.nx*4.2;
      player.vel.z=(wr.tz||0)*sp+wr.nz*4.2;
      player.vel.y=7.8;player.wallrun=null;look.rollT=0;addFlow(3);
      player.grounded=false;player.coyote=0;player.jumpBuf=0;
    }else if(player.grounded||player.coyote>0){
      player.vel.y=8.8+clamp(Math.hypot(player.vel.x,player.vel.z)*0.10,0,1.8); // прыжок с разгона — дальше
      if(player.sliding){
        const shs=Math.hypot(player.vel.x,player.vel.z);
        if(shs>0.5){
          const ns=Math.min(22,shs+(player.slideBoostReady?1.7:0.7));
          player.vel.x*=ns/shs;player.vel.z*=ns/shs;
        }
        player.slideBoostReady=false;
        if(!shift){player.sliding=false;player.h=1.8;player.rollT=0;}
        addFlow(2);
      }
      player.grounded=false;player.coyote=0;player.jumpBuf=0;
    }else if(player.wallKickCd<=0){
      // wall-kick: отскок от стены в воздухе — паркурный инструмент, не хват
      const hvx=player.vel.x,hvz=player.vel.z,hl=Math.hypot(hvx,hvz);
      const dirs=hl>1?[[hvx/hl,hvz/hl]]:[];
      dirs.push([fwdX,fwdZ],[rX,rZ],[-rX,-rZ]);
      for(const d of dirs){
        const hit=findWall(d[0],d[1]);
        if(hit){
          const dn=hvx*hit.nx+hvz*hit.nz;
          let kx=(hvx-hit.nx*dn)*1.08+hit.nx*5.2,kz=(hvz-hit.nz*dn)*1.08+hit.nz*5.2;
          const kh=Math.hypot(kx,kz);if(kh>22){kx*=22/kh;kz*=22/kh;}
          player.vel.x=kx;player.vel.z=kz;player.vel.y=8.6;
          player.wallKickCd=0.25;player.jumpBuf=0;addFlow(4);shake=Math.min(1,shake+0.3);thud(0.2,150,0.12);
          player.grounded=false;
          break;
        }
      }
    }
  }
  player.grounded=false;
  player.pos.x+=player.vel.x*dt;collideAxis(0);
  player.pos.z+=player.vel.z*dt;collideAxis(2);
  const vyBefore=player.vel.y;
  player.pos.y+=player.vel.y*dt;collideAxis(1);
  if(player.grounded&&shift&&!player.sliding&&Math.hypot(player.vel.x,player.vel.z)>4)startSlide();
  else if(player.grounded&&vyBefore<-11&&!player.sliding&&Math.hypot(player.vel.x,player.vel.z)>2.5)startRoll();
  if(player.grounded)player.coyote=0.12;
  if(player.grounded)player.slideBoostReady=true;
  player.vaultCd-=dt;player.wallKickCd-=dt;
  if(player.grounded&&!player.sliding&&wl>0&&player.vaultCd<=0)tryVault(wx,wz,hsp);
  flowTick(dt,hsp);
  player.maxH=Math.max(player.maxH,player.pos.y);
}

/* ---------- per-frame sim (Наводнение, чекпойнты, метки, районы) ---------- */
function frameSim(sdt,now){
  // фиксированная диагональная плоскость монотонно идёт снизу-сзади вверх к финишу;
  // виляния и «возвраты» маршрута её не разворачивают — она всегда давит к маяку
  if(flood.pause>0)flood.pause-=sdt;
  else{
    const fdPre=(player.pos.x-flood.p.x)*flood.n.x+(player.pos.y-flood.p.y)*flood.n.y+(player.pos.z-flood.p.z)*flood.n.z;
    let sp=2.9+tier*0.24;
    if(fdPre>42)sp*=2.1;
    flood.p.x+=flood.n.x*sp*sdt;
    flood.p.y+=flood.n.y*sp*sdt;
    flood.p.z+=flood.n.z*sp*sdt;
  }
  floodDistNow=(player.pos.x-flood.p.x)*flood.n.x+(player.pos.y-flood.p.y)*flood.n.y+(player.pos.z-flood.p.z)*flood.n.z;
  if(floodDistNow<0.3)die();
  const nt=clamp(Math.floor(Math.max(0,player.pos.y)/10),0,DISTRICTS.length-1);
  if(nt!==tier){
    tier=nt;applyDistrict(tier);
    toast('РАЙОН '+(tier+1)+' · '+DISTRICTS[tier][0],tier===1?'подсказка: удерживай Q — Reaction Time':'');
  }
  let padIdx=0;
  for(const pd of pads){
    const myPad=padIdx++;
    if(pd.active)continue;
    if(Math.hypot(player.pos.x-pd.x,player.pos.z-pd.z)<1.5&&Math.abs(player.pos.y-pd.y)<1.6){
      pd.active=true;
      pd.mesh.material.emissiveIntensity=1.5;
      pd.mesh.material.color.setHex(0x7dffc0);
      const pdAhead=(pd.x-flood.p.x)*flood.n.x+(pd.y-flood.p.y)*flood.n.y+(pd.z-flood.p.z)*flood.n.z;
      if(pdAhead<7){flood.p.x-=flood.n.x*(7-pdAhead);flood.p.y-=flood.n.y*(7-pdAhead);flood.p.z-=flood.n.z*(7-pdAhead);}
      flood.pause=3;
      addFlow(6);
      ghostSplits.push(+runTime.toFixed(2));
      let splitTxt='наводнение отброшено вниз';
      if(ghostData&&ghostData.splits&&ghostData.splits[myPad]!==undefined){
        const d=runTime-ghostData.splits[myPad];
        splitTxt=(d<=0?'сплит −':'+')+Math.abs(d).toFixed(1)+' к призраку';
      }
      toast('ЧЕКПОЙНТ',splitTxt);
    }
  }
  for(const s of shards){
    if(s.taken)continue;
    s.mesh.rotation.y+=2*sdt;
    s.mesh.position.y=s.y+Math.sin(now*0.002+s.x)*0.1;
    if(Math.hypot(player.pos.x-s.x,(player.pos.y+0.9)-s.y,player.pos.z-s.z)<1.4){
      s.taken=true;s.mesh.visible=false;runMarks++;addFlow(4);pulseMarks();
    }
  }
  if(beacon&&!player.won){
    if(Math.hypot(player.pos.x-beacon.x,(player.pos.y+0.9)-beacon.y,player.pos.z-beacon.z)<2.6)winRun();
  }
  ghostRecT+=sdt;
  if(ghostRecT>=0.1){ghostRecT=0;ghostRec.push([+runTime.toFixed(2),+player.pos.x.toFixed(2),+player.pos.y.toFixed(2),+player.pos.z.toFixed(2),+look.yaw.toFixed(2)]);}
}

/* ---------- visuals per frame ---------- */
look.rollT=0;
function visualFrame(dt,now){
  const p=player.pos;
  const eye=player.sliding?0.85:1.62;
  const hsp=Math.hypot(player.vel.x,player.vel.z);
  if(player.grounded&&hsp>0.5&&!player.sliding)look.bob+=dt*hsp*1.7;
  const bobA=Math.min(1,hsp/8);
  const bobY=Math.sin(look.bob*2)*0.035*bobA;
  const rollT=player.wallrun?look.rollT:(player.sliding?0.1:0);
  look.roll=lerp(look.roll,rollT,1-Math.exp(-8*dt));
  camera.position.set(p.x,p.y+eye+bobY,p.z);
  shake*=Math.exp(-7*dt);
  if(shake>0.02){
    camera.position.x+=(Math.random()-0.5)*shake*0.05;
    camera.position.y+=(Math.random()-0.5)*shake*0.05;
    camera.position.z+=(Math.random()-0.5)*shake*0.05;
  }
  camera.rotation.set(look.pitch,look.yaw,look.roll);
  const fovT=78+Math.min(1,hsp/10)*5+(player.redline?8:0)+(player.rtOn?4:0);
  camera.fov=lerp(camera.fov,fovT,1-Math.exp(-6*dt));
  camera.updateProjectionMatrix();
  // палитра: фон/туман к району, туман краснеет у Наводнения
  const prox=clamp(1-floodDistNow/12,0,1);
  bgCur.lerp(bgTgt,1-Math.exp(-1.5*dt));
  grayCur.lerp(grayTgt,1-Math.exp(-1.5*dt));
  grayMat.color.copy(grayCur);
  bgSky.copy(bgCur).lerp(REDCOL,prox*0.3);
  scene.fog.color.copy(bgCur).lerp(REDCOL,prox*0.55);
  // Наводнение
  floodMesh.position.set(flood.p.x+flood.t.x*55,flood.p.y+flood.t.y*55,flood.p.z+flood.t.z*55);
  floodMesh.rotation.order='YXZ';
  floodMesh.rotation.y=Math.atan2(flood.n.x,flood.n.z);
  floodMesh.rotation.x=-Math.asin(clamp(flood.n.y,-1,1));
  floodGlow.position.copy(floodMesh.position);
  floodGlow.rotation.copy(floodMesh.rotation);
  floodMat.opacity=0.8+0.06*Math.sin(now*0.002);
  orangeMat.emissiveIntensity=0.22+(player.flow/100)*1.1;
  camera.updateMatrixWorld();
  // руки
  for(const h of hands){
    h.gripK=lerp(h.gripK,h.grip?1:0,1-Math.exp(-10*dt));
    const g=h.gripK;
    const sh=h.st<3.5?(3.5-h.st)*0.012:0;
    const t=now/1000;
    h.group.position.set(
      h.side*lerp(0.26,0.14,g)+Math.sin(t*37+h.side*3)*sh,
      lerp(-0.36,-0.12,g)+Math.sin(t*41)*sh*1.4+bobY*0.5,
      lerp(-0.5,-0.44,g));
    if(h.grip&&h.anchor&&g>0.02){
      // рука визуально лежит на холде: проецируем якорь в пространство камеры
      _v.copy(h.anchor.p);camera.worldToLocal(_v);
      h.group.position.x=lerp(h.group.position.x,clamp(_v.x,-0.55,0.55),g);
      h.group.position.y=lerp(h.group.position.y,clamp(_v.y,-0.55,0.32),g);
      h.group.position.z=lerp(h.group.position.z,clamp(_v.z,-2.0,-0.35),g);
    }
    if(h.fingers)h.fingers.rotation.x=-1.25*g+Math.sin(t*41)*sh*1.4;
    h.group.rotation.x=lerp(-0.5,-1.15,g)+Math.sin(look.bob*2)*0.03;
    h.group.rotation.y=h.side*lerp(0.18,0.05,g);
    h.mat.color.setHex(0xd8cfc4).lerp(REDCOL,1-h.st/10);
    h.mat.emissive.setHex(0xff0000);
    h.mat.emissiveIntensity=h.lock>0?(Math.sin(t*30)>0?0.5:0):0;
  }
  // призрак лучшего забега этого сида
  if(ghostData&&ghostData.points.length){
    const pts=ghostData.points;
    if(runTime<=pts[pts.length-1][0]){
      while(ghostIdx<pts.length-2&&pts[ghostIdx+1][0]<=runTime)ghostIdx++;
      const ga=pts[ghostIdx],gb=pts[Math.min(pts.length-1,ghostIdx+1)];
      const gspan=Math.max(0.001,gb[0]-ga[0]),gk=clamp((runTime-ga[0])/gspan,0,1);
      ghostMesh.position.set(lerp(ga[1],gb[1],gk),lerp(ga[2],gb[2],gk)+0.9,lerp(ga[3],gb[3],gk));
      let gdy=gb[4]-ga[4];while(gdy>Math.PI)gdy-=2*Math.PI;while(gdy<-Math.PI)gdy+=2*Math.PI;
      ghostMesh.rotation.y=ga[4]+gdy*gk;
      ghostMesh.visible=true;
    }else ghostMesh.visible=false;
  }else ghostMesh.visible=false;
  // HUD
  el('height').textContent=Math.max(0,Math.round(p.y))+' м';
  el('timer').textContent='⏱ '+fmtTime(runTime)+(ghostData?' · ◎ '+fmtTime(ghostData.time):'');
  el('marksVal').textContent='◆ '+(meta.marks+runMarks);
  el('flow').style.height=player.flow+'%';
  el('rt').style.width=player.rt+'%';
  el('rt').style.background=player.rtOn?'#fff':'#cfd4d9';
  el('redline-lbl').style.opacity=player.redline?1:0;
  const fd=Math.max(0,floodDistNow);
  el('flood').textContent='НАВОДНЕНИЕ '+Math.round(fd)+' м';
  el('flood').style.opacity=fd<6?(0.55+0.45*Math.sin(now/120)):0.9;
  el('vig').style.boxShadow=`inset 0 0 140px ${40+60*prox}px rgba(255,45,45,${0.12+0.5*prox+(player.dead?0.55:0)})`;
  el('edge').style.boxShadow=player.redline?'inset 0 0 120px 24px rgba(255,122,28,.4)':'inset 0 0 120px 20px rgba(255,122,28,0)';
  if(toastT>0){toastT-=dt;if(toastT<=0)el('toast').style.opacity=0;}
  // диагностическая строка (помогает удалённо находить проблемы окружения)
  frames++;diagT+=dt;
  if(diagT>=0.25){
    const fps=Math.round(frames/diagT);frames=0;diagT=0;
    const st=!started?'меню':player.dead?'смерть':player.won?'финиш':paused?'пауза':'бег';
    const lockS=lockMode?(document.pointerLockElement===canvas?'захват':'запрос'):'мышь';
    const foc=(typeof document.hasFocus==='function')?(document.hasFocus()?'✓':'✗'):'?';
    el('diag').textContent=`fps ${fps} · ${st} · ${lockS} · клавиша ${lastKey||'-'} · mousemove ${mouseMoves} · фокус ${foc}${document.hidden?' · СКРЫТ':''}${frame._errShown?' · ОШИБКА!':''}`;
  }
}

/* Драйвер кадра: RAF + страховка на случай троттлинга requestAnimationFrame
   (встречается в iframe-превью и фоновых табах). Таймер в Worker не троттлится,
   при его недоступности — setInterval. Страховка вступает в дело, только если
   RAF молчит дольше 250 мс. */
function tick(){
  if(performance.now()-lastRaf>250){
    if(started&&!paused&&!player.dead&&!player.won&&lockMode&&
       document.pointerLockElement!==canvas&&performance.now()-lockRequestedAt>1600)lockFail();
    frame(1);
  }
}
try{
  if(typeof Worker==='undefined')throw 0;
  const tickWorker=new Worker(URL.createObjectURL(
    new Blob(['setInterval(function(){postMessage(0)},33);'],{type:'text/javascript'})));
  tickWorker.onmessage=()=>tick();
}catch(e){ setInterval(tick,33); }

/* ---------- main loop ---------- */
let last=performance.now(),idleT=0,idleHinted=false;
let lastRaf=performance.now(),frames=0,diagT=0;
function frame(viaTick){
  requestAnimationFrame(()=>frame(0));
  const now=performance.now(); // единый таймлайн для RAF-вызова и вызова из таймера-страховки
  if(now-last<8)return; // защита от двойного шага (RAF + таймер-страховка)
  if(!viaTick)lastRaf=now; // lastRaf — только для детекта сталла RAF: тик таймера его не освежает
  const dt=Math.min(0.05,(now-last)/1000);last=now;
  try{
    // watchdog тихого отказа lock: дублируем в frame() — при живом RAF сработает здесь
    if(started&&!paused&&!player.dead&&!player.won&&lockMode&&
       document.pointerLockElement!==canvas&&performance.now()-lockRequestedAt>1600)lockFail();
    const playing=started&&!paused&&!player.dead&&!player.won;
    if(playing){
      const inputAlive=keys.KeyW||keys.KeyA||keys.KeyS||keys.KeyD||keys.Space||
        hands[0].want||hands[1].want||player.hang||player.mantling;
      if(inputAlive)idleT=0;
      else{
        idleT+=dt;
        if(idleT>6&&!idleHinted){idleHinted=true;
          toast('WASD — БЕГ · ЛКМ/ПКМ У ПРИЦЕЛА — ХВАТ','Space — прыжок/grab-jump · Shift — подкат · Q — Reaction Time');}
      }
      // Reaction Time (Q): замедление времени (§10)
      const wantRT=(keys.KeyQ||false)&&player.rt>1;
      if(wantRT&&!player.rtOn)player.rtOn=true;
      if(player.rtOn){
        player.rt-=42*dt;
        if(player.rt<=0||!keys.KeyQ){player.rtOn=false;player.rt=Math.max(0,player.rt);}
      }else player.rt=Math.min(100,player.rt+16*dt);
      const ts=player.rtOn?0.35:1;
      const sdt=dt*ts;
      runTime+=sdt;
      const sub=3,h=sdt/sub;
      for(let i=0;i<sub;i++)physics(h);
      frameSim(sdt,now);
    }
    if(player.dead&&!player.won)player.pos.y-=0.8*dt;
    visualFrame(dt,now);
    renderer.render(scene,camera);
  }catch(err){
    if(!frame._errShown){frame._errShown=true;console.error(err);
      toast('ОШИБКА ВЫПОЛНЕНИЯ: '+err.message,'скопируй из консоли и пришли мне — починю');}
  }
}

/* ---------- boot ---------- */
// отладочный доступ (тесты/консоль браузера); solids пересоздаётся при генерации — геттер
if(typeof window!=='undefined')window.__rl={p:player,hands,look,flags,k:keys,flood,get solids(){return solids;},get runTime(){return runTime;},get seed(){return currentSeed;},get ghostN(){return ghostData?ghostData.points.length:0;},get recN(){return ghostRec.length;},get splits(){return ghostSplits;}};
startRun((Math.random()*1e9)|0);
requestAnimationFrame(()=>frame(0));
// если игрок кликнул по меню до загрузки модуля — не теряем клик
if(typeof window!=='undefined'&&window.__wantStart)begin();
