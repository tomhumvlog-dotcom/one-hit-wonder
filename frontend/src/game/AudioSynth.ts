/** All game music and sound effects are synthesized locally with Web Audio. */
export class AudioSynth {
  private context:AudioContext|null=null;
  private master:GainNode|null=null;
  private musicTimer=0;
  private step=0;
  private enabled=false;
  private stations=['FLASH FM','FEVER 105','V-ROCK'];
  private station=0;
  private engineNextTime=0;

  async start(){if(this.enabled)return;const Ctx=window.AudioContext;if(!Ctx)return;this.context=new Ctx();this.master=this.context.createGain();this.master.gain.value=.15;this.master.connect(this.context.destination);await this.context.resume();this.enabled=true;this.step=0;this.playLoop()}
  private tone(frequency:number,duration:number,type:OscillatorType,volume:number,delay=0){if(!this.context||!this.master)return;const now=this.context.currentTime+delay,osc=this.context.createOscillator(),gain=this.context.createGain();osc.type=type;osc.frequency.setValueAtTime(frequency,now);gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),now+.018);gain.gain.exponentialRampToValueAtTime(.0001,now+duration);osc.connect(gain);gain.connect(this.master);osc.start(now);osc.stop(now+duration+.025)}
  private kick(){if(!this.context||!this.master)return;const now=this.context.currentTime,osc=this.context.createOscillator(),gain=this.context.createGain();osc.type='sine';osc.frequency.setValueAtTime(125,now);osc.frequency.exponentialRampToValueAtTime(42,now+.16);gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.16,now+.008);gain.gain.exponentialRampToValueAtTime(.0001,now+.19);osc.connect(gain);gain.connect(this.master);osc.start(now);osc.stop(now+.21)}
  private drum(kind:'snare'|'hat'){if(kind==='snare'){this.tone(185,.12,'triangle',.045);this.tone(330,.055,'square',.012,.012)}else this.tone(7600,.035,'sine',.009)}
  private playLoop(){if(!this.enabled)return;const root=[55,49,41.2][this.station],melody=[[440,523.25,659.25,783.99,659.25,587.33,523.25,392],[392,493.88,587.33,659.25,587.33,493.88,440,329.63],[329.63,392,493.88,587.33,659.25,587.33,493.88,392]][this.station],progression=[0,3,5,4],bar=Math.floor(this.step/16)%4,beat=this.step%8;
    if(this.step%16===0){const rootNote=root*Math.pow(2,progression[bar]/12);for(const [multiple,index]of[[2,1],[2.5,3],[3,5],[4,1]] as [number,number][]){const stationBoost=this.station===1?1.02:1;this.tone(rootNote*multiple*stationBoost,1.75,this.station===2?'sawtooth':'triangle',this.station===2?.014:.024,index*.018)}}
    if(this.step%2===0){this.kick();const bass=root*(beat===6?3:2);this.tone(bass,.2,this.station===1?'sawtooth':'triangle',.07)}
    if(beat===2||beat===6)this.drum('snare');else if(this.step%2===1)this.drum('hat');
    if(this.step%2===0||this.station===0){const note=melody[Math.floor(this.step/2)%melody.length];this.tone(note,.19,this.station===1?'square':'triangle',this.station===1?.022:.034)}
    this.step++;this.musicTimer=window.setTimeout(()=>this.playLoop(),250);
  }
  setStation(index:number){this.station=(index+this.stations.length)%this.stations.length;this.step=0;return this.stations[this.station]}
  nextStation(){return this.setStation(this.station+1)}
  currentStation(){return this.stations[this.station]}
  engine(speed:number){if(!this.context||speed<.5||this.context.currentTime<this.engineNextTime)return;this.engineNextTime=this.context.currentTime+.12;this.tone(48+Math.min(115,speed*4),.095,'sawtooth',.013)}
  effect(kind:'jump'|'pickup'|'shot'|'siren'|'mission'){if(kind==='pickup'){this.tone(880,.12,'sine',.12);this.tone(1320,.16,'sine',.08,.08)}else if(kind==='jump')this.tone(260,.12,'triangle',.08);else if(kind==='shot'){this.tone(120,.11,'sawtooth',.16);this.tone(55,.16,'square',.05,.04)}else if(kind==='mission'){this.tone(660,.15,'triangle',.09);this.tone(880,.2,'triangle',.09,.13)}else{this.tone(740,.2,'square',.04);this.tone(540,.2,'square',.04,.22)}}
  dispose(){this.enabled=false;window.clearTimeout(this.musicTimer);void this.context?.close();this.context=null;this.master=null}
}
