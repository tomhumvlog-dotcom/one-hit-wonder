import * as THREE from 'three';
import type { SocialPost } from './SocialBridge';

export type WorldMission = { id: string; label: string; position: THREE.Vector3; kind: 'race' | 'delivery' | 'stunt'; radius: number };
export type Pickup = { mesh: THREE.Group; value: number; kind: 'cash' | 'bribe' | 'tape' };
export type ViceWorld = { scene: THREE.Scene; missions: WorldMission[]; pickups: Pickup[]; billboards: THREE.Mesh[]; playerSpawn: THREE.Vector3 };

const mat = (color: THREE.ColorRepresentation, roughness = .75, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const box = (w: number, h: number, d: number, material: THREE.Material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);

export class WorldBuilder {
  private scene = new THREE.Scene();
  private billboardCanvases: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture }[] = [];
  private billboards: THREE.Mesh[] = [];
  private feedVersion=0;
  private oceanGeometry:THREE.PlaneGeometry|null=null;
  private oceanBase:Float32Array|null=null;
  private windowTextures=new Map<string,THREE.CanvasTexture>();
  build(): ViceWorld {
    this.scene.background = new THREE.Color('#332858');
    this.scene.fog = new THREE.Fog('#332858', 190, 610);
    this.scene.add(new THREE.HemisphereLight('#c1caff', '#122435', 2.05));
    const sun = new THREE.DirectionalLight('#ffae91', 2.6); sun.position.set(-140, 210, -80); this.scene.add(sun);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(660, 660), mat('#c9a67c')); ground.rotation.x = -Math.PI / 2; ground.position.y = -.08; ground.receiveShadow = true; this.scene.add(ground);
    this.addOcean(); this.addRoads(); this.addDistricts(); this.addPalms(); this.addSocialPlaza(); this.addStreetLights();
    const missions = this.addMissions(); const pickups = this.addPickups();
    this.addSkyline();
    return { scene: this.scene, missions, pickups, billboards: this.billboards, playerSpawn: new THREE.Vector3(0, 0, 20) };
  }
  private addOcean() {
    const seaGeometry = new THREE.PlaneGeometry(320, 660, 80, 140); seaGeometry.rotateX(-Math.PI / 2); seaGeometry.translate(320, -.2, 0);this.oceanGeometry=seaGeometry;this.oceanBase=new Float32Array(seaGeometry.attributes.position.array as ArrayLike<number>);
    const sea = new THREE.Mesh(seaGeometry, new THREE.MeshStandardMaterial({ color: '#17667e', roughness: .3, metalness: .25, transparent: true, opacity: .94 })); this.scene.add(sea);
    const sand = box(72, .12, 660, mat('#edc08b')); sand.position.set(184, -.01, 0); this.scene.add(sand);
    const boardwalk = box(13, .22, 660, mat('#a96c53')); boardwalk.position.set(148, .08, 0); this.scene.add(boardwalk);
    for (let z = -290; z < 310; z += 24) { const wave = new THREE.Mesh(new THREE.TorusGeometry(2.1, .035, 3, 18, Math.PI), new THREE.MeshBasicMaterial({ color: '#70e8e5', transparent: true, opacity: .32 })); wave.rotation.x = Math.PI / 2; wave.position.set(160 + Math.sin(z) * 4, .02, z); this.scene.add(wave); }
    for (let z = -280; z < 300; z += 38) this.addHotel(117, z);
  }
  private addHotel(x: number, z: number) {
    const colors = ['#e7b5b5', '#8cc7c7', '#e7d6a0', '#c3acd7']; const color = colors[Math.abs(Math.floor(z / 38)) % colors.length];
    const building = box(23, 28 + Math.random() * 10, 25, mat(color)); building.position.set(x, building.geometry.parameters.height / 2, z); building.castShadow = true; this.scene.add(building);
    const deco = box(24, 1.2, 26, mat('#f7d5c6')); deco.position.set(x, building.position.y + 11, z); this.scene.add(deco);
    this.addWindows(x, building.position.y, z, 23, 25, '#fff1bf');
    const sign = this.neonText(['OCEAN', 'SUNSET', 'PALM', 'MIRAGE'][Math.abs(Math.floor(z / 38)) % 4], '#ff2a85'); sign.position.set(x, building.position.y + 7, z + 12.8); this.scene.add(sign);
  }
  private addRoads() {
    const road = mat('#242636', .94), line = new THREE.MeshBasicMaterial({ color: '#ffce78' }), white = new THREE.MeshBasicMaterial({ color: '#e1e5e8' });
    for (let x = -240; x <= 160; x += 80) { const r = box(13, .08, 600, road); r.position.set(x, .01, 0); this.scene.add(r); for (let z = -285; z < 285; z += 20) { const stripe = box(.25, .1, 8, line); stripe.position.set(x, .07, z); this.scene.add(stripe); } }
    for (let z = -240; z <= 240; z += 80) { const r = box(560, .08, 13, road); r.position.set(-35, .01, z); this.scene.add(r); for (let x = -300; x < 235; x += 20) { const stripe = box(8, .1, .25, white); stripe.position.set(x, .07, z); this.scene.add(stripe); } }
    for (const z of [-160, -80, 0, 80, 160]) for (const x of [-160, -80, 0, 80]) this.addCrosswalk(x, z);
  }
  private addCrosswalk(x: number, z: number) { const white = new THREE.MeshBasicMaterial({ color: '#eef0f0' }); for (let i = -4; i <= 4; i++) { const stripe = box(1.4, .1, 6, white); stripe.position.set(x + i * 1.9, .08, z - 10); this.scene.add(stripe); } }
  private addDistricts() {
    const colors = ['#27526a', '#344e69', '#4c5072', '#315c63', '#654b72', '#2c6970'];
    for (let z = -220; z <= 220; z += 40) for (let x = -220; x <= 100; x += 40) {
      if (Math.abs(x % 80) < 14 || Math.abs(z % 80) < 14 || (Math.abs(x) < 38 && Math.abs(z) < 38) || x > 65 && Math.abs(z) < 190) continue;
      const w = 19 + Math.random() * 8, d = 18 + Math.random() * 8, h = 16 + Math.random() * (Math.abs(x) < 130 ? 90 : 44);
      const building = box(w, h, d, mat(colors[Math.floor(Math.random() * colors.length)], .38, .32)); building.position.set(x, h / 2, z); building.castShadow = true; building.receiveShadow = true; this.scene.add(building);
      this.addWindows(x, h / 2, z, w, d, '#6deaff');if(h>75&&Math.random()>.76)this.addHelipad(x,h,z);
      if (Math.random() > .7) { const roof = new THREE.Mesh(new THREE.CylinderGeometry(0, 5, 8, 4), mat('#ff8c96')); roof.position.set(x, h + 4, z); this.scene.add(roof); }
    }
    this.addPort();
  }
  private addWindows(x: number, y: number, z: number, w: number, d: number, glow: string) {
    const texture = this.windowTexture(glow); const m = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide });
    for (const side of [-1, 1]) { const pane = new THREE.Mesh(new THREE.PlaneGeometry(w * .84, Math.min(50, y * 1.55)), m); pane.position.set(x, y, z + side * (d / 2 + .015)); this.scene.add(pane); }
    const sidePane = new THREE.Mesh(new THREE.PlaneGeometry(d * .84, Math.min(50, y * 1.55)), m); sidePane.rotation.y = Math.PI / 2; sidePane.position.set(x + w / 2 + .02, y, z); this.scene.add(sidePane);
  }
  private windowTexture(color: string) { const cached=this.windowTextures.get(color);if(cached)return cached;const c = document.createElement('canvas'); c.width = 256; c.height = 512; const ctx = c.getContext('2d')!; ctx.fillStyle = '#122537'; ctx.fillRect(0,0,256,512); for(let y=12;y<512;y+=30)for(let x=12;x<256;x+=28){ctx.fillStyle=Math.random()>.26?color:'#243341';ctx.globalAlpha=.25+Math.random()*.6;ctx.fillRect(x,y,14,18)}ctx.globalAlpha=1;const texture=new THREE.CanvasTexture(c);this.windowTextures.set(color,texture);return texture; }
  private addPalms() { for (let z = -295; z < 300; z += 28) for (const x of [136, 158, 180]) this.addPalm(x, z); for (let x = -280; x < 210; x += 55) { this.addPalm(x, -258); this.addPalm(x, 258); } }
  private addPalm(x: number, z: number) { const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.45, .75, 10, 7), mat('#8b5944')); trunk.position.set(x, 5, z); trunk.rotation.z = (Math.random()-.5)*.13; this.scene.add(trunk); const crown = new THREE.Group(); crown.position.set(x, 10, z); for(let i=0;i<7;i++){const leaf=new THREE.Mesh(new THREE.ConeGeometry(.55,8,5),mat(i%2?'#397e68':'#4a9873'));leaf.rotation.z=Math.PI/2;leaf.rotation.y=i*Math.PI*2/7;leaf.position.set(Math.cos(i*Math.PI*2/7)*2.1,0,Math.sin(i*Math.PI*2/7)*2.1);crown.add(leaf)}this.scene.add(crown); }
  private addPort() { const floor = box(150,.2,105,mat('#555665')); floor.position.set(-205,.02,195); this.scene.add(floor); const colors=['#de5e50','#e3ae50','#317c87','#48659a']; for(let row=0;row<3;row++)for(let col=0;col<5;col++){const c=box(18,8,8,mat(colors[(row+col)%colors.length]));c.position.set(-255+col*23,4+row*8,160+row*12);c.castShadow=true;this.scene.add(c);for(let n=0;n<7;n++){const rib=box(.13,7.5,8.1,mat('#24303b'));rib.position.set(c.position.x-8+n*2.5,c.position.y,c.position.z);this.scene.add(rib)}}for(let i=0;i<5;i++){const ramp=new THREE.Mesh(new THREE.BoxGeometry(14,1.4,22),mat('#45dce4'));ramp.position.set(-270+i*26,.75,235);ramp.rotation.x=-.18;this.scene.add(ramp)} }
  private addHelipad(x:number,y:number,z:number){const pad=new THREE.Mesh(new THREE.CylinderGeometry(7,7,.18,32),mat('#303546'));pad.position.set(x,y+.15,z);this.scene.add(pad);const ring=new THREE.Mesh(new THREE.TorusGeometry(6,.12,6,32),new THREE.MeshBasicMaterial({color:'#f4f3e8'}));ring.rotation.x=Math.PI/2;ring.position.set(x,y+.27,z);this.scene.add(ring);const h=this.neonText('H','#f3f0dc',2.5);h.position.set(x,y+.32,z);this.scene.add(h)}
  private addSocialPlaza() { const pad = new THREE.Mesh(new THREE.CylinderGeometry(45,45,.5,48),mat('#17253a'));pad.position.set(0,.2,0);this.scene.add(pad);const ring=new THREE.Mesh(new THREE.TorusGeometry(37,.5,6,100),new THREE.MeshBasicMaterial({color:'#00f0ff'}));ring.rotation.x=Math.PI/2;ring.position.y=.7;this.scene.add(ring);const dais=box(18,2,12,mat('#39284c'));dais.position.set(0,1,-18);this.scene.add(dais);const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=512;this.drawFeed(canvas,[]);const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;this.billboardCanvases.push({canvas,texture});const frame=box(25,13,.5,mat('#ff2a85'));frame.position.set(0,11,-26.3);this.scene.add(frame);const screen=new THREE.Mesh(new THREE.PlaneGeometry(24,12),new THREE.MeshBasicMaterial({map:texture,toneMapped:false}));screen.position.set(0,11,-26);this.scene.add(screen);this.billboards.push(screen); }
  private drawFeed(canvas:HTMLCanvasElement,posts:SocialPost[]) {const version=++this.feedVersion,ctx=canvas.getContext('2d')!;const bg=ctx.createLinearGradient(0,0,1024,512);bg.addColorStop(0,'#101c39');bg.addColorStop(1,'#301741');ctx.fillStyle=bg;ctx.fillRect(0,0,1024,512);ctx.fillStyle='#ff2a85';ctx.font='bold 30px monospace';ctx.fillText('VICE SOCIAL  •  LIVE FROM THE PLAZA',42,55);ctx.fillStyle='#00f0ff';ctx.font='bold 17px monospace';ctx.fillText('#VICECITY   #NIGHTLIFE   #SUNSET',44,91);const samples=posts.length?posts:[{username:'vicecity',displayName:'Social Plaza',text:'Your community posts glow here. Share a moment from Vice City!'}];samples.slice(0,3).forEach((post,i)=>{const y=130+i*118;ctx.fillStyle='rgba(255,255,255,.09)';ctx.fillRect(40,y,944,98);ctx.save();ctx.beginPath();ctx.arc(83,y+48,30,0,Math.PI*2);ctx.clip();ctx.fillStyle=['#fa6c9e','#30b8c8','#a371da'][i];ctx.fillRect(53,y+18,60,60);ctx.fillStyle='#fff';ctx.font='bold 25px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText((post.displayName||post.username).slice(0,1).toUpperCase(),83,y+48);ctx.restore();if(post.avatarUrl){const avatar=new Image();avatar.crossOrigin='anonymous';avatar.onload=()=>{if(version!==this.feedVersion)return;ctx.save();ctx.beginPath();ctx.arc(83,y+48,30,0,Math.PI*2);ctx.clip();ctx.drawImage(avatar,53,y+18,60,60);ctx.restore();const item=this.billboardCanvases[0];if(item)item.texture.needsUpdate=true};avatar.src=post.avatarUrl}ctx.fillStyle=i===0?'#ff82bc':'#6df4ff';ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.font='bold 22px sans-serif';ctx.fillText(`@${post.username}`,128,y+32);ctx.fillStyle='#c7d3e9';ctx.font='20px sans-serif';const text=post.text.length>88?post.text.slice(0,85)+'…':post.text;ctx.fillText(text,128,y+67);ctx.fillStyle='#ff9900';ctx.font='16px monospace';ctx.fillText(post.tag?`#${post.tag}`:'● LIVE',850,y+30)}); }
  setPosts(posts:SocialPost[]) { const item=this.billboardCanvases[0]; if(!item)return;this.drawFeed(item.canvas,posts);item.texture.needsUpdate=true; }
  animate(time:number){if(!this.oceanGeometry||!this.oceanBase)return;const positions=this.oceanGeometry.attributes.position as THREE.BufferAttribute;for(let i=0;i<positions.count;i++){const x=this.oceanBase[i*3],y=this.oceanBase[i*3+1],z=this.oceanBase[i*3+2];positions.setY(i,y+.42*Math.sin(x*.045+time*1.3)*Math.cos(z*.035-time*.85))}positions.needsUpdate=true;this.oceanGeometry.computeVertexNormals()}
  private addMissions():WorldMission[] { const data:[string,string,number,number,WorldMission['kind']][]=[['ocean-race','STREET RACE',130,-120,'race'],['vip-delivery','VIP DELIVERY',-180,80,'delivery'],['stunt-jump','STUNT JUMP',-275,230,'stunt']];return data.map(([id,label,x,z,kind])=>{const g=new THREE.Group();g.name=`mission:${id}`;const ring=new THREE.Mesh(new THREE.TorusGeometry(4,.26,8,28),new THREE.MeshBasicMaterial({color:kind==='race'?'#00f0ff':'#ff2a85'}));ring.rotation.x=Math.PI/2;ring.position.y=2;g.add(ring);const beam=new THREE.Mesh(new THREE.CylinderGeometry(.3,1.2,3,12,1,true),new THREE.MeshBasicMaterial({color:kind==='race'?'#00f0ff':'#ff2a85',transparent:true,opacity:.25,side:THREE.DoubleSide}));beam.position.y=1.3;g.add(beam);g.position.set(x,0,z);this.scene.add(g);return{id,label,kind,radius:7,position:new THREE.Vector3(x,0,z)}}); }
  private addPickups():Pickup[] { const pickups:Pickup[]=[];for(let i=0;i<18;i++){const kind=i===13?'bribe':i===16?'tape':'cash',group=new THREE.Group();const coin=new THREE.Mesh(new THREE.TorusGeometry(.65,.18,6,16),new THREE.MeshStandardMaterial({color:kind==='bribe'?'#00f0ff':kind==='tape'?'#ff2a85':'#ffcf55',emissive:kind==='cash'?'#704000':'#530b39',emissiveIntensity:1.3}));coin.rotation.x=Math.PI/2;group.add(coin);const sign=this.neonText(kind==='cash'?'$':kind==='bribe'?'★':'V','#ffe07a',1.4);sign.position.y=1;group.add(sign);const x=-220+Math.random()*380,z=-230+Math.random()*460;group.position.set(x,1.2,z);this.scene.add(group);pickups.push({mesh:group,value:kind==='cash'?100:kind==='tape'?500:0,kind})}return pickups; }
  private addStreetLights() { for(let z=-240;z<=240;z+=80)for(const x of[-248,168]){const pole=new THREE.Mesh(new THREE.CylinderGeometry(.15,.24,9,6),mat('#4e5266'));pole.position.set(x,4.5,z);this.scene.add(pole);const lamp=new THREE.PointLight('#ff83c8',7,23,2);lamp.position.set(x,8.6,z);this.scene.add(lamp);const bulb=new THREE.Mesh(new THREE.SphereGeometry(.35,8,8),new THREE.MeshBasicMaterial({color:'#ff85d3'}));bulb.position.copy(lamp.position);this.scene.add(bulb)} }
  private addSkyline() { const sun=new THREE.Mesh(new THREE.CircleGeometry(38,48),new THREE.MeshBasicMaterial({color:'#ff755f'}));sun.position.set(270,100,-320);this.scene.add(sun);for(let i=0;i<6;i++){const stripe=box(76,1.3,.2,new THREE.MeshBasicMaterial({color:'#ffb57b'}));stripe.position.set(270,75+i*8,-319);this.scene.add(stripe)} }
  private neonText(text:string,color:string,size=2.5) { const c=document.createElement('canvas');c.width=512;c.height=128;const ctx=c.getContext('2d')!;ctx.clearRect(0,0,512,128);ctx.font='bold 70px monospace';ctx.textAlign='center';ctx.shadowColor=color;ctx.shadowBlur=18;ctx.fillStyle=color;ctx.fillText(text,256,88);const texture=new THREE.CanvasTexture(c);const mesh=new THREE.Mesh(new THREE.PlaneGeometry(size*4,size),new THREE.MeshBasicMaterial({map:texture,transparent:true,side:THREE.DoubleSide,toneMapped:false}));return mesh; }
  dispose() { this.scene.traverse((object)=>{if(object instanceof THREE.Mesh){object.geometry.dispose();const materials=Array.isArray(object.material)?object.material:[object.material];materials.forEach((material)=>{if('map'in material&&material.map)material.map.dispose();material.dispose()})}});this.billboardCanvases=[];this.billboards=[];this.windowTextures.clear();this.oceanGeometry=null;this.oceanBase=null; }
}
