import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import clsx from 'clsx';
import { ChevronLeft, MessageCircle, Phone, PhoneCall, Send } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { useAuth } from '../store/auth';
import { useUI, toast } from '../store/ui';
import { emit, useSocketEvent } from '../lib/socket';
import { relTime, timeFmt, dayLabel, STATUS_LABEL } from '../lib/format';
import { startCall } from '../lib/call';
import { Avatar, Empty, Spinner } from '../components/ui';
import type { BookingStatus, Conversation, Message, Role } from '../lib/types';

interface Convo {
  id: string;
  bookingStatus: BookingStatus;
  jobId: string;
  jobTitle: string;
  startAt: number;
  address?: string;
  other: { id: string; name: string; role: Role; isBot: boolean };
}

const QUICK: Record<string, string[]> = {
  worker: ['I am on my way', 'I have reached, where should I come?', 'Running 10 minutes late, sorry', 'What should I wear?', 'Is food provided?'],
  employer: ['Please reach 15 minutes early', 'Come to the back gate', 'Where are you now?', 'Thank you, great work today', 'Wear black trousers and a white shirt'],
};

export default function Chat() {
  const { id } = useParams();
  const me = useAuth((s) => s.user)!;
  const [list, setList] = useState<Conversation[] | null>(null);

  const loadList = () => api.get<{ conversations: Conversation[] }>('/chats').then((r) => setList(r.conversations));
  useEffect(() => {
    loadList();
  }, []);
  useSocketEvent<Message>('chat:message', () => loadList());

  return (
    <div className="chat-frame -mx-4 -mb-28 -mt-4 flex overflow-hidden bg-white md:mx-0 md:my-0 md:h-[calc(100vh-6rem)] md:rounded-3xl md:border md:border-line lg:h-[calc(100vh-4rem)]">
      <aside className={clsx('w-full shrink-0 overflow-y-auto border-r border-line md:w-80', id && 'hidden md:block')}>
        <h1 className="px-4 pb-2 pt-4 text-2xl font-extrabold">Chats</h1>
        {!list ? (
          <div className="p-6">
            <Spinner />
          </div>
        ) : list.length === 0 ? (
          <p className="px-4 py-6 text-sm text-slate-600">Chats open automatically when you are confirmed for a shift{me.role === 'employer' ? ' or someone applies to yours' : ''}.</p>
        ) : (
          <ul>
            {list.map((c) => (
              <li key={c.id}>
                <Link to={`/chat/${c.id}`} className={clsx('flex items-center gap-3 px-4 py-3 transition hover:bg-mist', id === c.id && 'bg-neel-50')}>
                  <Avatar name={c.other?.name || '?'} size={44} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-semibold">{c.other?.name}</span>
                      {c.last && <span className="shrink-0 text-xs text-slate-500">{relTime(c.last.at)}</span>}
                    </div>
                    <div className="truncate text-xs text-slate-500">{c.jobTitle}</div>
                    <div className={clsx('truncate text-sm', c.unread ? 'font-semibold text-ink' : 'text-slate-600')}>{c.last ? (c.last.from === me.id ? `You: ${c.last.text}` : c.last.text) : 'Say hello'}</div>
                  </div>
                  {c.unread > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-sindoor-500 px-1.5 text-xs font-bold text-white">{c.unread}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <section className={clsx('min-w-0 flex-1', !id && 'hidden md:flex')}>
        {id ? <Thread key={id} id={id} onRead={loadList} /> : <Empty icon={<MessageCircle className="h-8 w-8" />} title="Pick a chat" body="Talk to the people you are working with. Calls are free and your number stays private." />}
      </section>
    </div>
  );
}

function Thread({ id, onRead }: { id: string; onRead: () => void }) {
  const me = useAuth((s) => s.user)!;
  const nav = useNavigate();
  const setActive = useUI((s) => s.setActiveConvo);
  const [convo, setConvo] = useState<Convo | null>(null);
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout>>();
  const lastTyping = useRef(0);

  useEffect(() => {
    setActive(id);
    api
      .get<{ convo: Convo; messages: Message[] }>(`/chats/${id}`)
      .then((r) => {
        setConvo(r.convo);
        setMsgs(r.messages);
        api.post(`/chats/${id}/read`).then(onRead).catch(() => {});
      })
      .catch((e) => setErr(errMsg(e)));
    return () => setActive(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [msgs.length, typing]);

  useSocketEvent<Message>('chat:message', (m) => {
    if (m.convoId !== id) return;
    setMsgs((x) => (x.some((y) => y.id === m.id) ? x : [...x, m]));
    if (m.from !== me.id) {
      setTyping(false);
      api.post(`/chats/${id}/read`).catch(() => {});
    }
  });
  useSocketEvent<{ convoId: string; userId: string }>('chat:typing', (p) => {
    if (p.convoId !== id || p.userId === me.id) return;
    setTyping(true);
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => setTyping(false), 3500);
  });

  const send = async (t = text) => {
    const body = t.trim();
    if (!body) return;
    setText('');
    try {
      const { message } = await api.post<{ message: Message }>(`/chats/${id}/messages`, { text: body });
      setMsgs((x) => (x.some((y) => y.id === message.id) ? x : [...x, message]));
    } catch (e) {
      toast({ title: 'Message not sent', body: errMsg(e), tone: 'red' });
      setText(body);
    }
  };

  const onType = (v: string) => {
    setText(v);
    if (Date.now() - lastTyping.current > 2000) {
      lastTyping.current = Date.now();
      emit('chat:typing', { convoId: id });
    }
  };

  if (err) return <p className="p-6 text-sm">{err}</p>;
  if (!convo)
    return (
      <div className="grid flex-1 place-items-center">
        <Spinner />
      </div>
    );

  const shiftLink = me.role === 'worker' ? `/w/shifts/${convo.id}` : `/e/jobs/${convo.jobId}`;
  const closed = ['cancelled', 'rejected', 'withdrawn', 'no_show'].includes(convo.bookingStatus);

  return (
    <div className="flex h-full w-full flex-col">
      <header className="flex items-center gap-3 border-b border-line px-3 py-2.5 md:px-4">
        <button onClick={() => nav('/chat')} className="rounded-lg p-1.5 hover:bg-mist md:hidden" aria-label="Back to chats">
          <ChevronLeft className="h-5 w-5" />
        </button>
        <Avatar name={convo.other.name} size={40} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold">{convo.other.name}</div>
          <Link to={shiftLink} className="block truncate text-xs text-neel-600 hover:underline">
            {convo.jobTitle}, {dayLabel(convo.startAt)} {timeFmt(convo.startAt)} ({STATUS_LABEL[convo.bookingStatus].toLowerCase()})
          </Link>
        </div>
        <button
          onClick={() => startCall({ id: convo.other.id, name: convo.other.name, role: convo.other.role }, convo.id)}
          disabled={closed}
          className="grid h-10 w-10 place-items-center rounded-full bg-mehendi-500 text-white hover:bg-mehendi-600 disabled:opacity-40"
          aria-label={`Call ${convo.other.name}`}
        >
          <Phone className="h-4 w-4" />
        </button>
      </header>

      <div className="flex-1 space-y-2 overflow-y-auto bg-mist px-3 py-4 md:px-6">
        <p className="mx-auto max-w-sm rounded-xl bg-white/70 px-3 py-2 text-center text-xs text-slate-600">Phone numbers stay hidden. Calls go through ShiftSathi, and chats are kept for safety and disputes.</p>
        {msgs.map((m, i) => {
          const mine = m.from === me.id;
          const showDay = i === 0 || dayLabel(m.at) !== dayLabel(msgs[i - 1].at);
          return (
            <div key={m.id}>
              {showDay && <div className="my-3 text-center text-xs font-semibold text-slate-500">{dayLabel(m.at)}</div>}
              {m.type === 'system' ? (
                <p className="mx-auto max-w-md text-center text-xs text-slate-600">{m.text}</p>
              ) : m.type === 'call' ? (
                <p className="mx-auto flex w-fit items-center gap-2 rounded-full bg-white px-3 py-1 text-xs text-slate-600">
                  <PhoneCall className="h-3.5 w-3.5" />
                  {m.text}, {timeFmt(m.at)}
                </p>
              ) : (
                <div className={clsx('flex', mine ? 'justify-end' : 'justify-start')}>
                  <div className={clsx('max-w-[80%] rounded-2xl px-3.5 py-2 text-[15px] shadow-sm', mine ? 'rounded-br-md bg-neel-600 text-white' : 'rounded-bl-md bg-white text-ink')}>
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                    <div className={clsx('mt-0.5 text-right text-[11px]', mine ? 'text-neel-100' : 'text-slate-400')}>
                      {timeFmt(m.at)}
                      {mine && (m.readBy.includes(convo.other.id) ? ', seen' : '')}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {typing && (
          <div className="flex">
            <div className="rounded-2xl rounded-bl-md bg-white px-4 py-3 shadow-sm" aria-label={`${convo.other.name} is typing`}>
              <span className="flex gap-1">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${i * 120}ms` }} />
                ))}
              </span>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {closed ? (
        <p className="border-t border-line p-4 text-center text-sm text-slate-600">This booking was {STATUS_LABEL[convo.bookingStatus].toLowerCase()}, so the chat is closed.</p>
      ) : (
        <div className="border-t border-line bg-white p-3">
          <div className="scrollbar-none mb-2 flex gap-2 overflow-x-auto">
            {(QUICK[me.role] || []).map((q) => (
              <button key={q} onClick={() => send(q)} className="shrink-0 rounded-full border border-line px-3 py-1 text-sm hover:border-neel-300 hover:bg-neel-50">
                {q}
              </button>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <input className="field flex-1" value={text} onChange={(e) => onType(e.target.value)} placeholder="Type a message" aria-label="Message" maxLength={1000} />
            <button type="submit" disabled={!text.trim()} className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-xl bg-neel-600 text-white hover:bg-neel-700 disabled:opacity-40" aria-label="Send">
              <Send className="h-5 w-5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
