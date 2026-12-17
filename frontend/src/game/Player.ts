import * as THREE from 'three';

export type Controls = { forward:boolean; backward:boolean; left:boolean; right:boolean; sprint:boolean; jump:boolean; handbrake:boolean };
const material=(color:string)=>new THREE.MeshStandardMaterial({color,roughness:.76});

export class Player {
  readonly group = new THREE.Group();
  private body = new THREE.Group();
  private legs: THREE.Group[]=[];
  private velocity = new THREE.Vector3();
  private grounded = true;
  private walkTime = 0;
  private readonly shirt = material('#ff8d74');
  constructor(private scene:THREE.Scene, spawn:THREE.Vector3) {
    this.group.position.copy(spawn);this.scene.add(this.group);this.group.add(this.body);
    const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.62,.8,4,8),this.shirt);torso.position.y=1.52;torso.castShadow=true;this.body.add(torso);
    const shirtFront=new THREE.Mesh(new THREE.BoxGeometry(.82,.45,.66),material('#ffcf72'));shirtFront.position.set(0,1.53,.18);this.body.add(shirtFront);
    const head=new THREE.Mesh(new THREE.SphereGeometry(.39,12,10),material('#d99c7d'));head.position.y=2.45;head.castShadow=true;this.body.add(head);
    const hair=new THREE.Mesh(new THREE.SphereGeometry(.4,12,6,0,Math.PI*2,0,Math.PI/2),material('#272438'));hair.position.y=2.58;this.body.add(hair);
    const glasses=new THREE.Mesh(new THREE.BoxGeometry(.63,.14,.12),new THREE.MeshStandardMaterial({color:'#161b2c',metalness:.55,roughness:.24}));glasses.position.set(0,2.48,.35);this.body.add(glasses);
    const arms=[-.72,.72].map(x=>{const limb=new THREE.Group();limb.position.set(x,1.88,0);const mesh=new THREE.Mesh(new THREE.CapsuleGeometry(.13,.65,3,6),this.shirt);mesh.position.y=-.34;mesh.castShadow=true;limb.add(mesh);this.body.add(limb);return limb});this.legs=arms;
    for(const x of[-.27,.27]){const leg=new THREE.Group();leg.position.set(x,.82,0);const mesh=new THREE.Mesh(new THREE.CapsuleGeometry(.17,.66,3,6),material('#27344a'));mesh.position.y=-.3;mesh.castShadow=true;leg.add(mesh);const shoe=new THREE.Mesh(new THREE.BoxGeometry(.28,.16,.43),material('#f1e4d6'));shoe.position.set(0,-.65,.09);leg.add(shoe);this.body.add(leg);this.legs.push(leg)}
    const shadow=new THREE.Mesh(new THREE.CircleGeometry(.63,18),new THREE.MeshBasicMaterial({color:'#08101c',transparent:true,opacity:.35}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.03;this.group.add(shadow);
  }
  update(dt:number,keys:Controls,cameraYaw:number,lockedInCar=false) {
    if(lockedInCar){this.body.visible=false;return}this.body.visible=true;
    // Camera faces toward +Z at yaw 0. Positive screen-right points toward -X.
    const x=Number(keys.left)-Number(keys.right),z=Number(keys.forward)-Number(keys.backward),moving=x!==0||z!==0;
    if(moving){const direction=new THREE.Vector3(x,0,z).normalize().applyAxisAngle(new THREE.Vector3(0,1,0),cameraYaw);const speed=keys.sprint?19:11;this.group.position.addScaledVector(direction,speed*dt);this.group.rotation.y=Math.atan2(direction.x,direction.z);this.walkTime+=dt*(keys.sprint?13:9)}
    if(keys.jump&&this.grounded){this.velocity.y=8.5;this.grounded=false}
    this.velocity.y-=22*dt;this.group.position.y+=this.velocity.y*dt;if(this.group.position.y<=0){this.group.position.y=0;this.velocity.y=0;this.grounded=true}
    this.legs.forEach((leg,i)=>{const phase=this.walkTime+(i%2?Math.PI:0);leg.rotation.x=moving?Math.sin(phase)*.52:0});this.body.position.y=this.grounded?Math.abs(Math.sin(this.walkTime*2))*.035:0;
    this.group.position.x=THREE.MathUtils.clamp(this.group.position.x,-305,305);this.group.position.z=THREE.MathUtils.clamp(this.group.position.z,-315,315);
  }
  setPosition(position:THREE.Vector3){this.group.position.copy(position)}
  get position(){return this.group.position}
  dispose(){this.scene.remove(this.group);this.group.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();const ms=Array.isArray(o.material)?o.material:[o.material];ms.forEach(m=>m.dispose())}})}
}
