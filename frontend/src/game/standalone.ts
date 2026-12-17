import { ViceCityEngine } from './Engine';
import type { GameStats, SocialPost } from './SocialBridge';
import './vice-city.css';

const root=document.querySelector<HTMLElement>('#vice-game-root');
if(root){
  const engine=new ViceCityEngine(root,{onScoreUpdate:(stats:GameStats)=>console.info('Vice Social City stats',stats),onShareMoment:(dataUrl:string,caption:string)=>{const link=document.createElement('a');link.href=dataUrl;link.download='vice-social-city-moment.jpg';link.click();console.info(caption)}});
  (window as Window&{ViceSocialCity?:{injectSocialFeedData:(posts:SocialPost[])=>void;onScoreUpdate:(listener:(stats:GameStats)=>void)=>()=>void;onShareMoment:(listener:(value:{dataUrl:string;caption:string})=>void)=>()=>void}}).ViceSocialCity={injectSocialFeedData:(posts)=>engine.injectSocialFeedData(posts),onScoreUpdate:(listener)=>engine.bridge.on('score',listener),onShareMoment:(listener)=>engine.bridge.on('share',listener)};
  window.addEventListener('pagehide',()=>{engine.dispose();delete(window as Window&{ViceSocialCity?:unknown}).ViceSocialCity},{once:true});
}
