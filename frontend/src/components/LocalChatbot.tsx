import { useState } from 'react';
import { Bot, Heart, MessageCircle, Send, X } from 'lucide-react';

const answers: { keys: string[]; title: string; answer: string }[] = [
  { keys: ['đăng ký', 'tạo tài khoản', 'register'], title: 'Đăng ký', answer: 'Chọn “Đăng ký ngay” ở màn hình đăng nhập, điền tên hiển thị, username, email và mật khẩu để tạo tài khoản.' },
  { keys: ['đăng nhập', 'login', 'mật khẩu'], title: 'Đăng nhập', answer: 'Bạn có thể đăng nhập bằng email hoặc username cùng mật khẩu đã đăng ký.' },
  { keys: ['quên mật khẩu', 'khôi phục', 'reset'], title: 'Quên mật khẩu', answer: 'Chọn “Quên mật khẩu?” ở màn hình đăng nhập và làm theo hướng dẫn khôi phục tài khoản.' },
  { keys: ['bài viết', 'đăng bài', 'post'], title: 'Đăng bài', answer: 'Nhấn nút “Tạo” hoặc dấu +, viết nội dung, thêm ảnh/video nếu muốn rồi đăng lên bảng tin.' },
  { keys: ['ảnh', 'video', 'media'], title: 'Ảnh và video', answer: 'Bạn có thể đính kèm ảnh hoặc video khi tạo bài viết. Shorts dành cho video ngắn.' },
  { keys: ['theo dõi', 'follow'], title: 'Theo dõi', answer: 'Mở trang cá nhân của người bạn muốn kết nối rồi nhấn nút theo dõi.' },
  { keys: ['thích', 'like', 'tim'], title: 'Thích bài viết', answer: 'Nhấn biểu tượng trái tim dưới bài viết để thích hoặc bỏ thích.' },
  { keys: ['bình luận', 'trả lời', 'reply'], title: 'Bình luận', answer: 'Mở bài viết và dùng phần trả lời để trò chuyện với tác giả, hoặc trả lời bình luận khác.' },
  { keys: ['đã lưu', 'lưu bài', 'bookmark'], title: 'Bài viết đã lưu', answer: 'Nhấn biểu tượng lưu trên bài viết. Bạn có thể xem lại trong mục “Đã lưu”.' },
  { keys: ['thông báo', 'notification'], title: 'Thông báo', answer: 'Mở mục “Thông báo” để xem hoạt động mới liên quan đến tài khoản và bài viết của bạn.' },
];

function findAnswer(question: string) {
  const normalized = question.toLocaleLowerCase('vi').trim();
  return answers.find((item) => item.keys.some((key) => normalized.includes(key)))?.answer
    ?? 'Mình chưa tìm thấy câu trả lời phù hợp. Bạn thử hỏi về đăng nhập, đăng bài, theo dõi, bình luận hoặc thông báo nhé!';
}

export function LocalChatbot() {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [chat, setChat] = useState<{ from: 'bot' | 'you'; text: string }[]>([
    { from: 'bot', text: 'Chào bạn! Mình là Miu, trợ lý KMAgram. Bạn cần mình chỉ gì nè?' },
  ]);
  const ask = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setChat((items) => [...items, { from: 'you', text: clean }, { from: 'bot', text: findAnswer(clean) }]);
    setQuestion('');
  };
  return <aside className="local-chatbot">
    {open && <section className="chatbot-panel" aria-label="Trợ lý Miu">
      <header><span className="chatbot-avatar"><Heart size={17} fill="currentColor" /></span><div><b>Miu · Trợ lý KMA</b><small>Trả lời nhanh, không cần mạng</small></div><button onClick={() => setOpen(false)} aria-label="Đóng chat"><X size={18} /></button></header>
      <div className="chatbot-messages" aria-live="polite">{chat.map((item, i) => <p key={i} className={`chatbot-bubble ${item.from}`}>{item.text}</p>)}</div>
      <div className="chatbot-suggestions">{answers.slice(0, 10).map((item) => <button key={item.title} onClick={() => ask(item.title)}>{item.title}</button>)}</div>
      <form onSubmit={(event) => { event.preventDefault(); ask(question); }}><input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Bạn muốn hỏi gì?" aria-label="Câu hỏi" /><button aria-label="Gửi câu hỏi"><Send size={17} /></button></form>
    </section>}
    <button className="chatbot-launcher" onClick={() => setOpen((value) => !value)} aria-label={open ? 'Đóng trợ lý Miu' : 'Mở trợ lý Miu'}>
      {open ? <X size={22} /> : <><span className="chatbot-face">૮ ˶ᵔ ᵕ ᵔ˶ ა</span><MessageCircle className="chatbot-launcher-icon" size={16} /><i>Miu</i></>}
    </button>
  </aside>;
}
