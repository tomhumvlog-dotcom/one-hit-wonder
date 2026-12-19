import { Check, Search, UserPlus } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../App';
import { Avatar } from '../components/Avatar';
import { PostCard } from '../components/PostCard';
import { Empty, ErrorState, Loading } from '../components/States';
import type { Page, Post, User } from '../types';

export function SearchPage() {
  const { user: me } = useAuth();
  const [q, setQ] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [tab, setTab] = useState<'users' | 'posts'>('users');
  const [users, setUsers] = useState<User[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [followBusy, setFollowBusy] = useState<Record<string, boolean>>({});
  const searched = Boolean(submittedQuery);

  const runSearch = useCallback(async (query: string, targetTab: 'users' | 'posts') => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setBusy(true);
    setError('');
    try {
      if (targetTab === 'users') {
        const data = await api<Page<User>>(`/search/users?q=${encodeURIComponent(trimmed)}`);
        setUsers(data.items);
      } else {
        const data = await api<Page<Post>>(`/search/posts?q=${encodeURIComponent(trimmed)}`);
        setPosts(data.items);
      }
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  const search = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = q.trim();
    if (!trimmed) return;
    setSubmittedQuery(trimmed);
    runSearch(trimmed, tab);
  };

  useEffect(() => {
    if (submittedQuery) {
      runSearch(submittedQuery, tab);
    }
  }, [tab, submittedQuery, runSearch]);

  const toggleFollow = async (target: User) => {
    if (followBusy[target.id]) return;
    setFollowBusy((current) => ({ ...current, [target.id]: true }));
    setError('');
    try {
      await api(`/users/${target.id}/follow`, { method: target.is_following ? 'DELETE' : 'POST' });
      setUsers((current) =>
        current.map((item) =>
          item.id === target.id
            ? {
                ...item,
                is_following: !item.is_following,
                followers_count: Math.max(0, item.followers_count + (item.is_following ? -1 : 1)),
              }
            : item,
        ),
      );
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setFollowBusy((current) => ({ ...current, [target.id]: false }));
    }
  };

  return (
    <>
      <div className="page-header">
        <p className="eyebrow">KHÁM PHÁ CỘNG ĐỒNG</p>
        <h1>Tìm kiếm</h1>
        <form className="search-box" onSubmit={search}>
          <Search />
          <input
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Tìm người hoặc nội dung..."
            aria-label="Từ khóa tìm kiếm"
          />
          <kbd>↵</kbd>
        </form>
        <div className="profile-tabs">
          <button type="button" className={tab === 'users' ? 'active' : ''} onClick={() => setTab('users')}>
            Mọi người
          </button>
          <button type="button" className={tab === 'posts' ? 'active' : ''} onClick={() => setTab('posts')}>
            Bài viết
          </button>
        </div>
      </div>

      {error && <ErrorState message={error} retry={() => runSearch(q, tab)} />}
      {busy ? (
        <Loading />
      ) : tab === 'users' ? (
        users.length ? (
          <div className="user-results">
            {users.map((person) => (
              <div className="user-row surface" key={person.id}>
                <Link to={`/${person.username}`}>
                  <Avatar user={person} />
                  <div>
                    <b>
                      {person.display_name}
                      {person.is_verified && <span className="verified">✓</span>}
                    </b>
                    <span>@{person.username}</span>
                    <small>{person.followers_count.toLocaleString('vi-VN')} người theo dõi</small>
                  </div>
                </Link>
                {me?.id !== person.id && (
                  <button
                    type="button"
                    className={person.is_following ? 'secondary-btn' : 'primary-btn'}
                    disabled={Boolean(followBusy[person.id])}
                    onClick={() => toggleFollow(person)}
                  >
                    {person.is_following ? (
                      <>
                        <Check size={15} /> Đang theo dõi
                      </>
                    ) : (
                      <>
                        <UserPlus size={16} /> Theo dõi
                      </>
                    )}
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <Empty
            title={searched ? 'Không tìm thấy người dùng nào' : 'Tìm người bạn quan tâm'}
            text={searched ? 'Thử nhập từ khóa khác hoặc kiểm tra lại chính tả.' : 'Tìm kiếm theo tên hiển thị hoặc username.'}
          />
        )
      ) : posts.length ? (
        <div className="post-list">
          {posts.map((post) => (
            <PostCard
              key={post.id}
              initial={post}
              onUpdate={(updated) => setPosts((current) => current.map((item) => (item.id === updated.id ? updated : item)))}
              onDelete={(id) => setPosts((current) => current.filter((item) => item.id !== id))}
            />
          ))}
        </div>
      ) : (
        <Empty
          title={searched ? 'Không tìm thấy bài viết nào' : 'Khám phá bài viết mới'}
          text={searched ? 'Không có bài viết nào khớp với từ khóa của bạn.' : 'Nhập từ khóa để tìm ảnh, video và nội dung liên quan.'}
        />
      )}
    </>
  );
}
