export type SocialPost = { id?: string; username: string; displayName?: string; text: string; avatarUrl?: string; tag?: string };
export type GameStats = { cash: number; wanted: number; distanceDriven: number; missionsCompleted: number; score: number };
type BridgeEvents = { score:GameStats; mission:string; crime:string; share:{dataUrl:string;caption:string}; feed:SocialPost[] };

/** Small event bridge between the standalone game and its host social app. */
export class ViceGameBridge {
  private listeners = new Map<keyof BridgeEvents, Set<(value:unknown)=>void>>();
  private posts: SocialPost[] = [];
  private callbacks: { onScoreUpdate?: (stats: GameStats) => void; onShareMoment?: (dataUrl: string, caption: string) => void };

  constructor(callbacks: ViceGameBridge['callbacks'] = {}) { this.callbacks = callbacks; }
  on<K extends keyof BridgeEvents>(event: K, listener: (value: BridgeEvents[K]) => void) {
    const set = this.listeners.get(event) ?? new Set();
    set.add(listener as (value:unknown)=>void);
    this.listeners.set(event, set);
    return () => set.delete(listener as (value:unknown)=>void);
  }
  emit<K extends keyof BridgeEvents>(event:K,value:BridgeEvents[K]) { this.listeners.get(event)?.forEach((listener) => listener(value)); }
  setPosts(posts: SocialPost[]) { this.posts = posts.slice(0, 8); this.emit('feed', this.posts); }
  getPosts() { return this.posts; }
  updateStats(stats: GameStats) { this.callbacks.onScoreUpdate?.(stats); this.emit('score', stats); }
  share(dataUrl: string, caption: string) { this.callbacks.onShareMoment?.(dataUrl, caption); this.emit('share', { dataUrl, caption }); }
  dispose() { this.listeners.clear(); this.posts = []; }
}
