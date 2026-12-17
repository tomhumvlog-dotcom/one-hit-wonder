import * as THREE from 'three';
import type { VehicleSystem } from './VehicleSystem';
import type { ViceGameBridge } from './SocialBridge';
import type { AudioSynth } from './AudioSynth';

export class WantedSystem{
  level=0;private lastCrime=0;private cooldown=0;private spawned=0;private crimePosition=new THREE.Vector3();
  constructor(private vehicles:VehicleSystem,private bridge:ViceGameBridge,private audio:AudioSynth){}
  crime(amount=1,position?:THREE.Vector3){if(position)this.crimePosition.copy(position);this.level=THREE.MathUtils.clamp(this.level+amount,0,5);this.lastCrime=performance.now()/1000;this.bridge.emit('crime',`wanted:${this.level}`);this.syncPolice();this.audio.effect('siren')}
  private syncPolice(){const desired=Math.ceil(this.level/2);while(this.spawned<desired){this.vehicles.spawnPolice(this.crimePosition);this.spawned++}while(this.spawned>desired){this.vehicles.removePolice();this.spawned--}}
  update(dt:number,position:THREE.Vector3){this.cooldown+=dt;if(this.level>0&&this.cooldown>4&&performance.now()/1000-this.lastCrime>24){this.level--;this.cooldown=0;this.syncPolice();this.bridge.emit('crime',`wanted:${this.level}`)}for(const cop of this.vehicles.cars.filter(c=>c.police)){if(cop.group.position.distanceTo(position)<5&&this.cooldown>1){this.cooldown=0;this.bridge.emit('crime','police-impact')}}}
  bribe(){if(this.level>0){this.level=Math.max(0,this.level-2);this.lastCrime=performance.now()/1000;this.syncPolice();return true}return false}
  dispose(){this.spawned=0}
}
