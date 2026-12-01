import {
    useEffect,
    useMemo,
    useRef,
    useState
} from 'react';

import {
    Activity,
    ArrowUp,
    Check,
    Copy,
    Download,
    FileCode2,
    FolderGit2,
    Image as ImageIcon,
    Menu,
    MessageSquare,
    Moon,
    Plus,
    Search,
    Settings2,
    Sparkles,
    Sun,
    Trash2,
    X,
    Zap,
    Puzzle,
    Github,
    GitBranch,
    ChevronRight,
    RefreshCw,
    Save,
    ExternalLink,
    StopCircle,
    Home,
    BookOpen,
    Mic,
    Volume2,
    WandSparkles,
    Clock3,
    Keyboard,
    Bookmark,
    Play,
    Command,
    Layers3
} from 'lucide-react';

import Studio from './Studio';
import ChessPage from './Chess';


type Msg = {
    role: 'user' | 'assistant';
    content: string;
    id: string;
    time: number;
};

type Chat = {
    id: string;
    title: string;
    messages: Msg[];
    updated: number;
};


const API = (
    import.meta.env.VITE_API_URL || ''
).replace(/\/$/, '');

const STORE = 'terra.chats.v3';

const makeId = () =>
    `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;


async function api(
    path: string,
    init: RequestInit = {}
) {
    const response = await fetch(`${API}${path}`, {
        ...init,
        headers: {
            'Content-Type': 'application/json',
            ...(init.headers || {})
        }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(
            data.detail ||
            data.message ||
            `Ошибка сервера: ${response.status}`
        );
    }

    return data;
}


// ======================================================
// TEXT HELPERS
// ======================================================

function normalizeText(text: string): string {
    return text
        .replace(/\r\n/g, '\n')
        .replace(/([.!?…])(?=[А-ЯЁA-Z])/g, '$1 ')
        .replace(/[ \t]+([,.;!?])/g, '$1');
}


// ======================================================
// MAIN APP
// ======================================================

export default function App() {

    // --------------------------------------------------
    // CHATS
    // --------------------------------------------------

    const [chats, setChats] = useState<Chat[]>(() => {
        try {
            return JSON.parse(
                localStorage.getItem(STORE) || '[]'
            );
        } catch {
            return [];
        }
    });

    const [activeId, setActiveId] = useState(() => {
        try {
            return (
                JSON.parse(
                    localStorage.getItem(STORE) || '[]'
                )[0]?.id || ''
            );
        } catch {
            return '';
        }
    });


    // --------------------------------------------------
    // INTERFACE
    // --------------------------------------------------

    const [input, setInput] = useState('');
    const [busy, setBusy] = useState(false);
    const [sidebar, setSidebar] = useState(false);
    const [search, setSearch] = useState('');
    const [dark, setDark] = useState(true);
    const [temperature, setTemperature] = useState(0.7);
    const [copied, setCopied] = useState('');
    const [notice, setNotice] = useState('');


    // --------------------------------------------------
    // PAGES
    // --------------------------------------------------

    const [page, setPage] = useState<'home' | 'chat' | 'images' | 'plugins' | 'settings' | 'notes' | 'tools' | 'web' | 'studio' | 'chess'>('home');
    const [commandOpen, setCommandOpen] = useState(false);
    const [notes, setNotes] = useState<{id:string;title:string;body:string;updated:number}[]>(() => { try { return JSON.parse(localStorage.getItem('shturman.notes.v1') || '[]'); } catch { return []; } });
    const [noteTitle, setNoteTitle] = useState('');
    const [noteBody, setNoteBody] = useState('');
    const [activeNote, setActiveNote] = useState('');
    const [listening, setListening] = useState(false);
    const [speaking, setSpeaking] = useState(false);
    const [focusMinutes, setFocusMinutes] = useState(25);
    const [focusSeconds, setFocusSeconds] = useState(0);
    const [focusRunning, setFocusRunning] = useState(false);
    const [urlInput, setUrlInput] = useState('');
    const [urlResult, setUrlResult] = useState<{url:string;title:string;content:string} | null>(null);
    const [urlBusy, setUrlBusy] = useState(false);
    const [prTitle, setPrTitle] = useState('Изменения от Штурмана');
    const [prBody, setPrBody] = useState('Изменения подготовлены в Штурмане.');
    const [prBranch, setPrBranch] = useState('shturman/feature-update');
    const [ghWorkingBranch, setGhWorkingBranch] = useState('');
    const [capabilities, setCapabilities] = useState<any[]>([]);


    // --------------------------------------------------
    // GITHUB
    // --------------------------------------------------

    const [ghRepo, setGhRepo] = useState('');
    const [ghToken, setGhToken] = useState('');
    const [ghConnected, setGhConnected] = useState(false);
    const [ghBusy, setGhBusy] = useState(false);
    const [ghItems, setGhItems] = useState<any[]>([]);
    const [ghPath, setGhPath] = useState('');
    const [ghFile, setGhFile] = useState('');
    const [ghContent, setGhContent] = useState('');
    const [ghCommit, setGhCommit] = useState(
        'Update via Shturman'
    );


    // --------------------------------------------------
    // IMAGE GENERATION
    // --------------------------------------------------

    const [prompt, setPrompt] = useState('');
    const [ratio, setRatio] = useState('1:1');
    const [imageBusy, setImageBusy] = useState(false);
    const [images, setImages] = useState<string[]>([]);


    // --------------------------------------------------
    // REFERENCES
    // --------------------------------------------------

    const endRef = useRef<HTMLDivElement>(null);

    const inputRef = useRef<HTMLTextAreaElement>(null);

    const abortRef = useRef<AbortController | null>(null);


    // --------------------------------------------------
    // ACTIVE CHAT
    // --------------------------------------------------

    const active = chats.find(
        chat => chat.id === activeId
    );

    const messages = active?.messages || [];


    // --------------------------------------------------
    // EFFECTS
    // --------------------------------------------------

    useEffect(() => {
        localStorage.setItem(
            STORE,
            JSON.stringify(chats)
        );
    }, [chats]);


    useEffect(() => { localStorage.setItem('shturman.notes.v1', JSON.stringify(notes)); }, [notes]);
    useEffect(() => { api('/api/capabilities').then(result => setCapabilities(result.modules || [])).catch(() => setCapabilities([])); }, []);
    useEffect(() => { const saved = localStorage.getItem('shturman.theme'); if (saved) setDark(saved !== 'light'); }, []);
    useEffect(() => { localStorage.setItem('shturman.theme', dark ? 'dark' : 'light'); }, [dark]);
    useEffect(() => {
        const onShortcut = (event: KeyboardEvent) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                setCommandOpen(true);
            }
            if (event.key === 'Escape') setCommandOpen(false);
        };
        window.addEventListener('keydown', onShortcut);
        return () => window.removeEventListener('keydown', onShortcut);
    }, []);
    useEffect(() => {
        if (!focusRunning) return;
        const timer = window.setInterval(() => {
            if (focusSeconds > 0) {
                setFocusSeconds(focusSeconds - 1);
                return;
            }
            if (focusMinutes <= 1) {
                setFocusMinutes(0);
                setFocusSeconds(0);
                setFocusRunning(false);
                setNotice('Сессия фокуса завершена. Отличная работа!');
                return;
            }
            setFocusMinutes(focusMinutes - 1);
            setFocusSeconds(59);
        }, 1000);
        return () => window.clearInterval(timer);
    }, [focusRunning, focusMinutes, focusSeconds]);

    useEffect(() => {
        endRef.current?.scrollIntoView({
            behavior: 'smooth'
        });
    }, [messages]);


    useEffect(() => {
        document.documentElement.dataset.theme =
            dark ? 'dark' : 'light';
    }, [dark]);


    useEffect(() => {
        api('/api/github/config')
            .then(result => {
                setGhConnected(result.connected);
                setGhRepo(result.repo || '');
            })
            .catch(() => {});
    }, []);


    useEffect(() => {
        return () => {
            abortRef.current?.abort();
        };
    }, []);


    // --------------------------------------------------
    // CHAT HELPERS
    // --------------------------------------------------

    function updateChat(
        id: string,
        callback: (chat: Chat) => Chat
    ) {
        setChats(previous =>
            previous.map(chat =>
                chat.id === id
                    ? callback(chat)
                    : chat
            )
        );
    }


    function newChat() {
        const chat: Chat = {
            id: makeId(),
            title: 'Новый диалог',
            messages: [],
            updated: Date.now()
        };

        setChats(previous => [
            chat,
            ...previous
        ]);

        setActiveId(chat.id);
        setPage('chat');
        setSidebar(false);
        setInput('');
    }


    function removeChat(id: string) {
        setChats(previous =>
            previous.filter(chat => chat.id !== id)
        );

        if (activeId === id) {
            const next = chats.find(
                chat => chat.id !== id
            );

            setActiveId(next?.id || '');
        }
    }


    // --------------------------------------------------
    // SEND MESSAGE
    // --------------------------------------------------

    async function send(text = input) {

        const clean = text.trim();

        if (!clean || busy) {
            return;
        }

        let chat = active;

        if (!chat) {
            chat = {
                id: makeId(),
                title: clean.slice(0, 38),
                messages: [],
                updated: Date.now()
            };

            setChats(previous => [
                chat!,
                ...previous
            ]);

            setActiveId(chat.id);
        }

        const chatId = chat.id;

        const userMessage: Msg = {
            role: 'user',
            content: clean,
            id: makeId(),
            time: Date.now()
        };

        const assistantMessage: Msg = {
            role: 'assistant',
            content: '',
            id: makeId(),
            time: Date.now()
        };

        const history = [
            ...chat.messages,
            userMessage
        ];

        updateChat(chatId, current => ({
            ...current,

            title: current.messages.length
                ? current.title
                : clean.slice(0, 38),

            messages: [
                ...history,
                assistantMessage
            ],

            updated: Date.now()
        }));

        setInput('');
        setBusy(true);

        const controller = new AbortController();

        abortRef.current = controller;

        let received = '';

        function append(delta: string) {
            received = normalizeText(
                received + delta
            );

            updateChat(chatId, current => ({
                ...current,

                messages: current.messages.map(message =>
                    message.id === assistantMessage.id
                        ? {
                            ...message,
                            content: received
                        }
                        : message
                ),

                updated: Date.now()
            }));
        }


        try {

            let modelHistory = history;
            const linkCandidate = clean.split(' ').find(part => part.startsWith('https://') || part.startsWith('http://'));
            const linkUrl = linkCandidate ? linkCandidate.replace(/[),.!?]+$/, '') : '';
            if (linkUrl) {
                setNotice('Читаю ссылку перед ответом…');
                try {
                    const pageData = await api('/api/read-url', {
                        method: 'POST',
                        body: JSON.stringify({url: linkUrl})
                    });
                    modelHistory = [
                        ...history.slice(0, -1),
                        {
                            ...userMessage,
                            content: clean + '\n\nСодержимое страницы «' + pageData.title + '» (' + pageData.url + '):\n' + pageData.content
                        }
                    ];
                    setNotice('Страница прочитана — Штурман учитывает её содержимое.');
                } catch (linkError) {
                    setNotice(linkError instanceof Error ? 'Не удалось прочитать ссылку: ' + linkError.message : 'Не удалось прочитать ссылку.');
                }
            }

            const response = await fetch(
                `${API}/api/chat`,
                {
                    method: 'POST',

                    headers: {
                        'Content-Type': 'application/json'
                    },

                    signal: controller.signal,

                    body: JSON.stringify({
                        messages: modelHistory.map(
                            ({ role, content }) => ({
                                role,
                                content
                            })
                        ),

                        stream: true,
                        temperature
                    })
                }
            );


            if (!response.ok) {
                const error = await response
                    .json()
                    .catch(() => ({}));

                throw new Error(
                    error.detail ||
                    error.message ||
                    `HTTP ${response.status}`
                );
            }


            if (!response.body) {
                throw new Error(
                    'Сервер не открыл поток ответа.'
                );
            }


            const reader = response.body.getReader();

            const decoder = new TextDecoder();

            let buffer = '';


            function processEvent(event: string) {

                const lines = event.split(/\r?\n/);

                for (const line of lines) {

                    if (!line.startsWith('data:')) {
                        continue;
                    }

                    const raw = line.slice(5).trim();

                    if (!raw || raw === '[DONE]') {
                        continue;
                    }

                    let data: any;

                    try {
                        data = JSON.parse(raw);
                    } catch {
                        continue;
                    }

                    if (data.error) {
                        throw new Error(data.error);
                    }

                    if (data.delta) {
                        append(data.delta);
                    }
                }
            }


            while (true) {

                const {
                    value,
                    done
                } = await reader.read();

                if (done) {
                    break;
                }

                buffer += decoder.decode(
                    value,
                    { stream: true }
                );

                const events = buffer.split(
                    /\r?\n\r?\n/
                );

                buffer = events.pop() || '';

                for (const event of events) {
                    processEvent(event);
                }
            }


            buffer += decoder.decode();

            if (buffer.trim()) {
                processEvent(buffer);
            }


            if (!received.trim()) {
                throw new Error(
                    'Получен пустой ответ. Проверьте модель и API-ключ.'
                );
            }

        } catch (error) {

            const message = error instanceof Error
                ? error.message
                : 'Неизвестная ошибка';

            if (
                message !== 'The operation was aborted.' &&
                message !== 'AbortError'
            ) {
                updateChat(chatId, current => ({
                    ...current,

                    messages: current.messages.map(item =>
                        item.id === assistantMessage.id
                            ? {
                                ...item,

                                content: item.content
                                    ? `${item.content}\n\n⚠️ ${message}`
                                    : `⚠️ ${message}`
                            }
                            : item
                    )
                }));
            }

        } finally {

            setBusy(false);

            abortRef.current = null;

            inputRef.current?.focus();
        }
    }


    function stop() {
        abortRef.current?.abort();
        setBusy(false);
    }


    // --------------------------------------------------
    // COPY
    // --------------------------------------------------

    async function copy(
        text: string,
        id: string
    ) {
        try {

            await navigator.clipboard.writeText(text);

            setCopied(id);

            setTimeout(() => {
                setCopied('');
            }, 1400);

        } catch {
            setNotice('Не удалось скопировать текст.');
        }
    }


    // --------------------------------------------------
    // EXPORT
    // --------------------------------------------------

    function exportChat() {

        if (!active) {
            return;
        }

        const content =
            `# ${active.title}\n\n` +
            active.messages.map(message =>
                `**${message.role === 'user' ? 'Вы' : 'Штурман'}**\n\n${message.content}`
            ).join('\n\n---\n\n');

        const blob = new Blob(
            [content],
            { type: 'text/markdown' }
        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement('a');

        link.href = url;
        link.download = 'shturman-chat.md';

        link.click();

        URL.revokeObjectURL(url);
    }


    // --------------------------------------------------
    // GITHUB
    // --------------------------------------------------

    async function connectGithub() {

        setGhBusy(true);

        try {

            const result = await api(
                '/api/github/config',
                {
                    method: 'POST',

                    body: JSON.stringify({
                        token: ghToken,
                        repo: ghRepo
                    })
                }
            );

            setGhConnected(true);

            setGhRepo(result.repo);

            setGhToken('');

            setNotice(
                `GitHub подключён: ${result.repo}`
            );

            loadTree('');

        } catch (error) {

            setNotice(
                error instanceof Error
                    ? error.message
                    : 'Не удалось подключить GitHub.'
            );

        } finally {
            setGhBusy(false);
        }
    }


    async function loadTree(path = '', selectedBranch = ghWorkingBranch) {

        setGhBusy(true);

        try {

            const result = await api(
                `/api/github/tree?path=${encodeURIComponent(path)}&ref=${encodeURIComponent(selectedBranch)}`
            );

            setGhItems(result.items || []);

            setGhPath(path);

        } catch (error) {

            setNotice(
                error instanceof Error
                    ? error.message
                    : 'Ошибка GitHub.'
            );

        } finally {
            setGhBusy(false);
        }
    }


    async function openGithubFile(path: string) {

        try {

            const result = await api(
                `/api/github/file?path=${encodeURIComponent(path)}&ref=${encodeURIComponent(ghWorkingBranch)}`
            );

            setGhFile(path);

            setGhContent(result.content);

        } catch (error) {

            setNotice(
                error instanceof Error
                    ? error.message
                    : 'Не удалось открыть файл.'
            );
        }
    }


    async function saveGithubFile() {

        setGhBusy(true);

        try {

            const result = await api(
                '/api/github/file',
                {
                    method: 'PUT',

                    body: JSON.stringify({
                        path: ghFile,
                        content: ghContent,
                        message: ghCommit,
                        branch: ghWorkingBranch || undefined
                    })
                }
            );

            setNotice(
                `Изменения сохранены: ${ghFile}`
            );

            if (result.commit) {
                window.open(
                    result.commit,
                    '_blank',
                    'noopener'
                );
            }

        } catch (error) {

            setNotice(
                error instanceof Error
                    ? error.message
                    : 'Ошибка сохранения.'
            );

        } finally {
            setGhBusy(false);
        }
    }


    async function disconnectGithub() {

        try {

            await api(
                '/api/github/config',
                { method: 'DELETE' }
            );

            setGhConnected(false);
            setGhItems([]);
            setGhFile('');
            setGhContent('');

            setNotice('GitHub отключён.');

        } catch (error) {

            setNotice(
                error instanceof Error
                    ? error.message
                    : 'Ошибка отключения.'
            );
        }
    }


    // --------------------------------------------------
    // IMAGE GENERATION
    // --------------------------------------------------

    async function generate() {

        if (!prompt.trim() || imageBusy) {
            return;
        }

        setImageBusy(true);

        try {

            const result = await api(
                '/api/images/generate',
                {
                    method: 'POST',

                    body: JSON.stringify({
                        prompt,
                        aspect_ratio: ratio
                    })
                }
            );

            if (result.images?.length) {

                setImages(previous => [
                    ...result.images,
                    ...previous
                ]);

            } else {

                setNotice(
                    'Генератор не вернул изображение.'
                );
            }

        } catch (error) {

            setNotice(
                error instanceof Error
                    ? error.message
                    : 'Ошибка генерации.'
            );

        } finally {
            setImageBusy(false);
        }
    }


    async function readWebPage() {
        if (!urlInput.trim() || urlBusy) return;
        setUrlBusy(true); setUrlResult(null);
        try {
            const result = await api('/api/read-url', {method:'POST', body:JSON.stringify({url:urlInput.trim()})});
            setUrlResult(result);
        } catch (error) {
            setNotice(error instanceof Error ? error.message : 'Не удалось прочитать ссылку.');
        } finally { setUrlBusy(false); }
    }

    async function createGithubBranch() {
        if (!ghConnected || ghBusy) return;
        setGhBusy(true);
        try {
            const result = await api('/api/github/branch', {method:'POST', body:JSON.stringify({title:prTitle,body:prBody,branch:prBranch})});
            setGhWorkingBranch(result.branch);
            setNotice(`Рабочая ветка создана: ${result.branch}`);
            loadTree('', result.branch);
        } catch (error) {
            setNotice(error instanceof Error ? error.message : 'Не удалось создать ветку.');
        } finally { setGhBusy(false); }
    }

    async function createGithubPr() {
        if (!ghConnected || ghBusy) return;
        if (!ghWorkingBranch) { setNotice('Сначала создайте рабочую ветку.'); return; }
        setGhBusy(true);
        try {
            const result = await api('/api/github/pull-request', {method:'POST', body:JSON.stringify({title:prTitle,body:prBody,branch:ghWorkingBranch})});
            setNotice(`Pull Request #${result.number} создан.`);
            if (result.url) window.open(result.url, '_blank', 'noopener,noreferrer');
        } catch (error) {
            setNotice(error instanceof Error ? error.message : 'Не удалось создать Pull Request.');
        } finally { setGhBusy(false); }
    }

    // PERSONAL WORKSPACE TOOLS
    function saveNote() {
        if (!noteBody.trim()) { setNotice('Добавьте текст заметки.'); return; }
        const id = activeNote || makeId();
        const item = { id, title: noteTitle.trim() || 'Новая заметка', body: noteBody, updated: Date.now() };
        setNotes(previous => [item, ...previous.filter(note => note.id !== id)]);
        setActiveNote(id); setNotice('Заметка сохранена на этом устройстве.');
    }
    function openNote(note: {id:string;title:string;body:string}) { setActiveNote(note.id); setNoteTitle(note.title); setNoteBody(note.body); }
    function createNote() { setActiveNote(''); setNoteTitle(''); setNoteBody(''); }
    function deleteNote(id: string) { setNotes(previous => previous.filter(note => note.id !== id)); if (activeNote === id) createNote(); }
    function startVoiceInput() {
        const w = window as any; const Speech = w.SpeechRecognition || w.webkitSpeechRecognition;
        if (!Speech) { setNotice('Голосовой ввод не поддерживается этим браузером.'); return; }
        const recognition = new Speech(); recognition.lang = 'ru-RU'; recognition.interimResults = true;
        recognition.onstart = () => setListening(true); recognition.onend = () => setListening(false);
        recognition.onerror = () => { setListening(false); setNotice('Не удалось распознать речь.'); };
        recognition.onresult = (event: any) => setInput(Array.from(event.results).map((result: any) => result[0].transcript).join(''));
        recognition.start();
    }
    function speakText(text: string) {
        if (!('speechSynthesis' in window)) { setNotice('Озвучивание не поддерживается.'); return; }
        if (speaking) { window.speechSynthesis.cancel(); setSpeaking(false); return; }
        const utterance = new SpeechSynthesisUtterance(text); utterance.lang = 'ru-RU'; utterance.rate = 1;
        utterance.onend = () => setSpeaking(false); utterance.onerror = () => setSpeaking(false);
        setSpeaking(true); window.speechSynthesis.speak(utterance);
    }
    function resetFocus() { setFocusRunning(false); setFocusMinutes(25); setFocusSeconds(0); }
    function useTemplate(text: string) { setInput(text); setPage('chat'); setTimeout(() => inputRef.current?.focus(), 80); }

    // --------------------------------------------------
    // SEARCH
    // --------------------------------------------------

    const filtered = useMemo(() => {

        const query = search.toLowerCase();

        return chats.filter(chat =>
            chat.title.toLowerCase().includes(query)
        );

    }, [chats, search]);


    const suggestions = [
        'Помоги создать красивый сайт',
        'Объясни сложную тему простыми словами',
        'Напиши Python-скрипт',
        'Придумай идею проекта'
    ];


    // ==================================================
    // RENDER
    // ==================================================

    return (

        <div className="app-shell">

            {/* SIDEBAR */}

            <aside className={`sidebar ${sidebar ? 'open' : ''}`}>

                <div className="brand">

                    <div className="brand-mark">
                        <Sparkles size={19} />
                    </div>

                    <span>Штурман</span>

                    <button
                        className="icon-btn close-sidebar"
                        onClick={() => setSidebar(false)}
                    >
                        <X size={17} />
                    </button>

                </div>


                <button
                    className="new-chat"
                    onClick={newChat}
                >
                    <Plus size={17} />
                    Новый диалог
                </button>


                <nav className="main-nav">

                    <button className={page === 'home' ? 'active' : ''} onClick={() => setPage('home')}>
                        <Home /> Главная
                    </button>

                    <button className={page === 'studio' ? 'active' : ''} onClick={() => setPage('studio')}>
                        <Layers3 /> Рабочий центр
                    </button>

                    <button className={page === 'chess' ? 'active' : ''} onClick={() => {setPage('chess');setSidebar(false);}}>
                        <span style={{fontSize:18,lineHeight:1}}>♟</span> Шахматы
                    </button>

                    <button
                        className={page === 'chat' ? 'active' : ''}
                        onClick={() => setPage('chat')}
                    >
                        <MessageSquare />
                        Чат
                    </button>

                    <button
                        className={page === 'images' ? 'active' : ''}
                        onClick={() => setPage('images')}
                    >
                        <ImageIcon />
                        Генерация изображений
                        <span className="nav-tag">AI</span>
                    </button>

                    <button className={page === 'notes' ? 'active' : ''} onClick={() => setPage('notes')}>
                        <BookOpen /> Заметки
                    </button>

                    <button className={page === 'web' ? 'active' : ''} onClick={() => setPage('web')}>
                        <ExternalLink /> Читать ссылки
                    </button>

                    <button className={page === 'tools' ? 'active' : ''} onClick={() => setPage('tools')}>
                        <WandSparkles /> Инструменты
                    </button>

                    <button
                        className={page === 'plugins' ? 'active' : ''}
                        onClick={() => setPage('plugins')}
                    >
                        <Puzzle />
                        Плагины
                    </button>

                </nav>


                <label className="search-box">

                    <Search size={15} />

                    <input
                        value={search}
                        onChange={event => setSearch(event.target.value)}
                        placeholder="Поиск по чатам"
                    />

                </label>


                <div className="side-label">
                    ИСТОРИЯ
                </div>


                <div className="chat-list">

                    {filtered.map(chat => (

                        <div
                            className={`history-row ${chat.id === activeId ? 'selected' : ''}`}
                            key={chat.id}
                        >

                            <button
                                className="history-item"
                                onClick={() => {
                                    setActiveId(chat.id);
                                    setPage('chat');
                                    setSidebar(false);
                                }}
                            >
                                <MessageSquare size={14} />

                                <span>
                                    {chat.title}
                                </span>
                            </button>


                            <button
                                className="delete-chat"
                                onClick={() => removeChat(chat.id)}
                                title="Удалить"
                            >
                                <Trash2 size={13} />
                            </button>

                        </div>

                    ))}

                </div>


                <div className="side-tools">

                    <button onClick={() => setPage('settings')}>
                        <Settings2 size={16} />
                        Настройки
                    </button>

                    <button onClick={() => setDark(value => !value)}>
                        {dark
                            ? <Sun size={16} />
                            : <Moon size={16} />
                        }

                        {dark ? 'Светлая тема' : 'Тёмная тема'}
                    </button>

                </div>


                <div className="side-bottom">

                    <div className="avatar">
                        Ш
                    </div>

                    <div>
                        <b>Штурман</b>
                        <small>ИИ-помощник</small>
                    </div>

                    <span className="online-dot" />

                </div>

            </aside>


            {sidebar && (
                <button
                    className="scrim"
                    onClick={() => setSidebar(false)}
                />
            )}


            {/* MAIN */}

            <main className="main">


                {/* TOPBAR */}

                <header className="topbar">

                    <button
                        className="icon-btn menu-btn"
                        onClick={() => setSidebar(!sidebar)}
                    >
                        <Menu size={20} />
                    </button>


                    <div className="model-pill">
                        <span className="status-dot" />
                        Штурман AI
                    </div>


                    <div className="top-actions">

                        <div className="connection">
                            <Activity size={14} />
                            Система активна
                        </div>


                        {page === 'chat' && active && (
                            <button
                                className="icon-btn"
                                title="Экспорт диалога"
                                onClick={exportChat}
                            >
                                <Download size={17} />
                            </button>
                        )}


                        <button className="icon-btn" onClick={() => setCommandOpen(true)} title="Быстрые команды · Ctrl+K"><Command size={17}/></button>

                        <button
                            className="icon-btn"
                            onClick={() => setPage('settings')}
                            title="Настройки"
                        >
                            <Settings2 size={18} />
                        </button>

                    </div>

                </header>


                {/* HOME DASHBOARD */}
                {page === 'home' && (
                    <section className="workspace home-workspace">
                        <div className="home-hero">
                            <div>
                                <div className="eyebrow">ВАШЕ ПРОСТРАНСТВО · ШТУРМАН AI</div>
                                <h1>Всё начинается <span>с идеи.</span></h1>
                                <p>Один помощник для мыслей, творчества, работы и новых проектов.</p>
                                <div className="home-hero-actions">
                                    <button className="primary-btn" onClick={newChat}><Plus size={16}/> Начать диалог</button>
                                    <button className="secondary-btn" onClick={() => setPage('images')}><ImageIcon size={15}/> Создать изображение</button>
                                </div>
                            </div>
                            <div className="home-orb"><div className="home-orb-inner"><Sparkles size={42}/></div></div>
                        </div>
                        <div className="dashboard-stats">
                            <div className="stat-card"><MessageSquare/><b>{chats.length}</b><span>диалогов сохранено</span></div>
                            <div className="stat-card"><BookOpen/><b>{notes.length}</b><span>личных заметок</span></div>
                            <div className="stat-card"><ImageIcon/><b>{images.length}</b><span>созданных изображений</span></div>
                            <div className="stat-card"><Activity/><b>AI</b><span>помощник готов</span></div>
                        </div>
                        <div className="dashboard-section-title"><div><div className="eyebrow">БЫСТРЫЙ ДОСТУП</div><h2>Что будем делать?</h2></div></div>
                        <div className="feature-grid">
                            <button className="feature-card" onClick={() => setPage('chat')}><span className="feature-icon"><MessageSquare/></span><b>Умный чат</b><small>Обсуждайте идеи, задавайте вопросы, пишите код.</small><ChevronRight/></button>
                            <button className="feature-card" onClick={() => setPage('studio')}><span className="feature-icon"><Layers3/></span><b>Рабочий центр</b><small>Проекты, задачи и библиотека AI-сценариев.</small><ChevronRight/></button>
                            <button className="feature-card" onClick={() => setPage('images')}><span className="feature-icon"><ImageIcon/></span><b>Арт-студия</b><small>Превращайте текстовые идеи в изображения.</small><ChevronRight/></button>
                            <button className="feature-card" onClick={() => setPage('notes')}><span className="feature-icon"><BookOpen/></span><b>Мои заметки</b><small>Сохраняйте планы, мысли и важные фрагменты.</small><ChevronRight/></button>
                            <button className="feature-card" onClick={() => setPage('tools')}><span className="feature-icon"><WandSparkles/></span><b>Инструменты</b><small>Голос, озвучка, шаблоны и таймер фокуса.</small><ChevronRight/></button>
                            <button className="feature-card" onClick={() => setPage('plugins')}><span className="feature-icon"><Puzzle/></span><b>Интеграции</b><small>GitHub, ветки и Pull Request.</small><ChevronRight/></button>
                            <button className="feature-card" onClick={() => setPage('web')}><span className="feature-icon"><ExternalLink/></span><b>Чтение сайтов</b><small>Откройте ссылку — Штурман извлечёт текст страницы.</small><ChevronRight/></button>
                            <button className="feature-card" onClick={() => setPage('settings')}><span className="feature-icon"><Settings2/></span><b>Настройки</b><small>Настройте внешний вид и поведение помощника.</small><ChevronRight/></button>
                        </div>
                        <div className="dashboard-section-title"><div><div className="eyebrow">НЕДАВНЯЯ АКТИВНОСТЬ</div><h2>Последние диалоги</h2></div><button className="text-action" onClick={() => setPage('chat')}>Открыть чат <ChevronRight size={14}/></button></div>
                        <div className="recent-list">
                            {chats.slice(0,4).map(chat => <button key={chat.id} onClick={() => {setActiveId(chat.id);setPage('chat');}}><MessageSquare size={16}/><span><b>{chat.title}</b><small>{chat.messages.length} сообщений · {new Date(chat.updated).toLocaleDateString('ru-RU')}</small></span><ChevronRight size={15}/></button>)}
                            {!chats.length && <div className="empty-state"><Sparkles/><b>Пока нет диалогов</b><span>Начните первый разговор — он появится здесь.</span></div>}
                        </div>
                    </section>
                )}

                {page === 'studio' && <Studio onUsePrompt={(text) => { setInput(text); setPage('chat'); setTimeout(() => inputRef.current?.focus(), 100); }} />}

                {page === 'chess' && <ChessPage />}

                {/* CHAT */}

                {page === 'chat' && (

                    <>

                        <section
                            className={`conversation ${messages.length ? 'has-messages' : ''}`}
                        >

                            {!messages.length ? (

                                <div className="welcome">

                                    <div className="orb">

                                        <div className="orb-core">

                                            <div className="crystal">

                                                <div className="crystal-face crystal-face-one" />

                                                <div className="crystal-face crystal-face-two" />

                                                <div className="crystal-face crystal-face-three" />

                                                <div className="crystal-light" />

                                            </div>

                                        </div>

                                    </div>


                                    <div className="eyebrow">
                                        ВАШ ИНТЕЛЛЕКТУАЛЬНЫЙ ПОМОЩНИК
                                    </div>


                                    <h1>
                                        Привет, я <span>Штурман.</span>
                                        <br />
                                        Чем займёмся?
                                    </h1>


                                    <p>
                                        Помогаю думать, создавать,
                                        программировать и находить ответы.
                                        Просто расскажите, что вам нужно.
                                    </p>


                                    <div className="suggestions">

                                        {suggestions.map((suggestion, index) => (

                                            <button
                                                key={suggestion}
                                                onClick={() => send(suggestion)}
                                            >

                                                <span className="suggestion-icon">

                                                    {index === 0
                                                        ? <Zap size={16} />
                                                        : index === 1
                                                            ? <Sparkles size={16} />
                                                            : index === 2
                                                                ? <FileCode2 size={16} />
                                                                : <ImageIcon size={16} />
                                                    }

                                                </span>


                                                <span className="suggestion-text">
                                                    {suggestion}
                                                </span>


                                                <span className="suggestion-arrow">
                                                    ↗
                                                </span>

                                            </button>

                                        ))}

                                    </div>

                                </div>

                            ) : (

                                <div className="messages">

                                    {messages.map(message => (

                                        <article
                                            className={`message ${message.role}`}
                                            key={message.id}
                                        >

                                            {message.role === 'assistant' && (

                                                <div className="message-avatar">
                                                    <Sparkles size={15} />
                                                </div>

                                            )}


                                            <div className="message-content">

                                                <div className="message-role">
                                                    {message.role === 'user'
                                                        ? 'ВЫ'
                                                        : 'ШТУРМАН'
                                                    }
                                                </div>


                                                <div className="message-text">

                                                    {message.content
                                                        ? message.content
                                                        : (
                                                            busy &&
                                                            message.id === messages[messages.length - 1]?.id
                                                        )
                                                            ? (
                                                                <span className="typing">
                                                                    <i />
                                                                    <i />
                                                                    <i />
                                                                </span>
                                                            )
                                                            : ''
                                                    }

                                                </div>


                                                {message.role === 'assistant' &&
                                                    message.content && (

                                                        <div className="message-actions">

                                                            <button onClick={() => speakText(message.content)}><Volume2 size={13}/> Озвучить</button>

                                                            <button
                                                                onClick={() => copy(
                                                                    message.content,
                                                                    message.id
                                                                )}
                                                            >

                                                                {copied === message.id
                                                                    ? <Check size={13} />
                                                                    : <Copy size={13} />
                                                                }

                                                                {copied === message.id
                                                                    ? 'Скопировано'
                                                                    : 'Копировать'
                                                                }

                                                            </button>

                                                        </div>

                                                    )}

                                            </div>

                                        </article>

                                    ))}


                                    <div ref={endRef} />

                                </div>

                            )}

                        </section>


                        {/* INPUT */}

                        <footer className="composer-wrap">

                            <div className="composer">

                                <textarea
                                    ref={inputRef}
                                    rows={1}
                                    value={input}
                                    placeholder="Напишите сообщение Штурману..."

                                    onChange={event => {

                                        setInput(event.target.value);

                                        event.target.style.height = 'auto';

                                        event.target.style.height =
                                            `${Math.min(event.target.scrollHeight, 160)}px`;
                                    }}

                                    onKeyDown={event => {

                                        if (
                                            event.key === 'Enter' &&
                                            !event.shiftKey
                                        ) {
                                            event.preventDefault();
                                            send();
                                        }

                                    }}
                                />


                                <div className="composer-bottom">

                                    <div className="composer-hints">

                                        <span>
                                            <span className="tiny-dot" />
                                            Штурман онлайн
                                        </span>

                                        <span>
                                            Shift + Enter — новая строка
                                        </span>

                                    </div>

                                    <div className="composer-extra-actions">
                                        <button className={listening ? 'voice-active' : ''} title="Голосовой ввод" onClick={startVoiceInput}><Mic size={16}/></button>
                                    </div>

                                    {busy ? (

                                        <button
                                            className="stop-btn"
                                            onClick={stop}
                                        >
                                            <StopCircle size={16} />
                                            Стоп
                                        </button>

                                    ) : (

                                        <button
                                            className="send-btn"
                                            disabled={!input.trim()}
                                            onClick={() => send()}
                                        >
                                            <ArrowUp size={19} />
                                        </button>

                                    )}

                                </div>

                            </div>


                            <div className="disclaimer">
                                Штурман может ошибаться. Проверяйте важную информацию.
                            </div>

                        </footer>

                    </>

                )}


                {/* IMAGE GENERATION */}

                {page === 'images' && (

                    <section className="workspace">

                        <div className="workspace-heading">

                            <div className="workspace-icon">
                                <ImageIcon />
                            </div>

                            <div>
                                <div className="eyebrow">
                                    ТВОРЧЕСКАЯ СТУДИЯ
                                </div>

                                <h1>
                                    Генерация <span>изображений</span>
                                </h1>

                                <p>
                                    Создавайте изображения по текстовому описанию.
                                </p>
                            </div>

                        </div>


                        <div className="glass-card generator-card">

                            <label>
                                Опишите изображение

                                <textarea
                                    className="prompt-box"
                                    value={prompt}
                                    onChange={event => setPrompt(event.target.value)}
                                    placeholder="Например: футуристический город на Марсе, фиолетовый закат, кинематографичный свет..."
                                    maxLength={2000}
                                />

                            </label>


                            <div className="generator-controls">

                                <label>
                                    Формат

                                    <select
                                        value={ratio}
                                        onChange={event => setRatio(event.target.value)}
                                    >
                                        <option>1:1</option>
                                        <option>16:9</option>
                                        <option>9:16</option>
                                        <option>4:3</option>
                                        <option>3:2</option>
                                        <option>2:3</option>
                                    </select>

                                </label>


                                <button
                                    className="primary-btn generate-btn"
                                    disabled={!prompt.trim() || imageBusy}
                                    onClick={generate}
                                >

                                    {imageBusy
                                        ? <RefreshCw className="spin" size={17} />
                                        : <Sparkles size={17} />
                                    }

                                    {imageBusy
                                        ? 'Создаём...'
                                        : 'Сгенерировать'
                                    }

                                </button>

                            </div>


                            <small className="muted-note">
                                Изображения создаются с помощью встроенной модели генерации.
                            </small>

                        </div>


                        <div className="section-title">
                            Ваши изображения
                        </div>


                        <div className="image-results">

                            {images.map((src, index) => (

                                <a
                                    key={index}
                                    href={src}
                                    target="_blank"
                                    rel="noreferrer"
                                >

                                    <img
                                        src={src}
                                        alt={`Shturman generation ${index + 1}`}
                                    />

                                    <span>
                                        <ExternalLink size={14} />
                                        Открыть оригинал
                                    </span>

                                </a>

                            ))}


                            {!images.length && (

                                <div className="empty-state">

                                    <ImageIcon size={30} />

                                    <b>
                                        Здесь появятся ваши изображения
                                    </b>

                                    <span>
                                        Введите описание и нажмите «Сгенерировать».
                                    </span>

                                </div>

                            )}

                        </div>

                    </section>

                )}



                {/* WEB READER */}
                {page === 'web' && (
                    <section className="workspace">
                        <div className="workspace-heading">
                            <div className="workspace-icon"><ExternalLink/></div>
                            <div><div className="eyebrow">ВСТРОЕННЫЙ ВЕБ-ИНСТРУМЕНТ</div><h1>Чтение <span>ссылок</span></h1><p>Штурман загрузит публичную страницу и подготовит её текст для анализа.</p></div>
                        </div>
                        <div className="glass-card web-reader-card">
                            <label className="web-url-label">Ссылка на сайт или статью
                                <input className="web-url-input" value={urlInput} onChange={e=>setUrlInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')readWebPage();}} placeholder="https://example.com/article"/>
                            </label>
                            <button className="primary-btn" disabled={!urlInput.trim()||urlBusy} onClick={readWebPage}>
                                {urlBusy?<RefreshCw className="spin" size={16}/>:<ExternalLink size={16}/>}
                                {urlBusy?'Читаю страницу…':'Прочитать страницу'}
                            </button>
                            <small className="muted-note">Доступны публичные HTML- и текстовые страницы. Внутренние адреса, локальные сети и перенаправления блокируются.</small>
                        </div>
                        {urlResult && <div className="glass-card web-result-card">
                            <div className="web-result-head"><div><div className="eyebrow">СТРАНИЦА ЗАГРУЖЕНА</div><h2>{urlResult.title}</h2><a href={urlResult.url} target="_blank" rel="noreferrer">{urlResult.url} <ExternalLink size={12}/></a></div>
                                <button className="secondary-btn" onClick={()=>{newChat();setInput('Проанализируй содержимое страницы. Выдели главное, проверь факты и объясни выводы.\\n\\n'+urlResult.content);}}>Обсудить с ИИ</button>
                            </div>
                            <div className="web-result-text">{urlResult.content}</div>
                        </div>}
                    </section>
                )}

                {/* PLUGINS */}

                {page === 'plugins' && (

                    <section className="workspace">

                        <div className="workspace-heading">

                            <div className="workspace-icon">
                                <Puzzle />
                            </div>

                            <div>
                                <div className="eyebrow">
                                    РАСШИРЕНИЯ ШТУРМАНА
                                </div>

                                <h1>
                                    Плагины
                                </h1>

                                <p>
                                    Подключайте внешние сервисы и работайте с ними.
                                </p>
                            </div>

                        </div>


                        <div className="capability-grid">
                            {capabilities.map((item: any) => (
                                <article className="capability-card" key={item.id}>
                                    <span className={`capability-dot ${item.available === true ? 'ready' : item.available === 'browser' ? 'device' : ''}`} />
                                    <div><b>{item.name}</b><small>{item.available === true ? 'Доступен' : item.available === 'browser' ? 'Зависит от устройства' : 'Требуется настройка'}</small></div>
                                </article>
                            ))}
                            {!capabilities.length && <div className="capability-card"><span className="capability-dot"/><div><b>Проверка модулей</b><small>Backend пока не ответил на запрос статуса</small></div></div>}
                        </div>

                        <div className="glass-card plugin-card">

                            <div className="plugin-title">

                                <div className="github-icon">
                                    <Github />
                                </div>

                                <div>
                                    <h2>GitHub</h2>

                                    <p>
                                        Просмотр файлов, чтение и отправка изменений.
                                    </p>
                                </div>

                                <span
                                    className={`connection-badge ${ghConnected ? 'connected' : ''}`}
                                >
                                    {ghConnected
                                        ? 'Подключён'
                                        : 'Не подключён'
                                    }
                                </span>

                            </div>


                            {!ghConnected ? (

                                <div className="github-form">

                                    <label>
                                        Personal Access Token

                                        <input
                                            type="password"
                                            value={ghToken}
                                            onChange={event => setGhToken(event.target.value)}
                                            placeholder="github_pat_…"
                                            autoComplete="off"
                                        />
                                    </label>


                                    <label>
                                        Репозиторий

                                        <input
                                            value={ghRepo}
                                            onChange={event => setGhRepo(event.target.value)}
                                            placeholder="username/repository"
                                        />
                                    </label>


                                    <button
                                        className="primary-btn"
                                        disabled={
                                            ghBusy ||
                                            !ghToken.trim() ||
                                            !ghRepo.includes('/')
                                        }
                                        onClick={connectGithub}
                                    >

                                        {ghBusy
                                            ? <RefreshCw className="spin" size={16} />
                                            : <Github size={16} />
                                        }

                                        Подключить GitHub

                                    </button>


                                    <small className="muted-note">
                                        Токен передаётся backend-серверу.
                                        Используйте минимальные права Contents:
                                        Read and write только для нужного репозитория.
                                        Не вставляйте токен в чат.
                                    </small>

                                </div>

                            ) : (

                                <>

                                    <div className="repo-toolbar">

                                        <b>
                                            <FolderGit2 size={16} />
                                            {ghRepo}
                                        </b>


                                        <button
                                            className="secondary-btn"
                                            onClick={() => loadTree(ghPath)}
                                        >
                                            <RefreshCw size={14} />
                                            Обновить
                                        </button>


                                        <button
                                            className="secondary-btn danger-btn"
                                            onClick={disconnectGithub}
                                        >
                                            Отключить
                                        </button>

                                    </div>

                                    <div className="glass-card github-pr-card">
                                        <div className="tool-heading"><Github/><div><b>Создать Pull Request</b><small>Создайте ветку, сохраните в неё файлы, затем откройте Pull Request.</small></div></div>
                                        <div className="github-pr-fields">
                                            <label>Название PR<input value={prTitle} onChange={e=>setPrTitle(e.target.value)} placeholder="Название изменений"/></label>
                                            <label>Новая ветка<input value={prBranch} onChange={e=>setPrBranch(e.target.value)} placeholder="shturman/new-feature"/></label>
                                            <label>Описание<textarea value={prBody} onChange={e=>setPrBody(e.target.value)} placeholder="Что изменилось и зачем?"/></label>
                                        </div>
                                        <div className="github-pr-actions">
                                            <button className="secondary-btn" disabled={ghBusy||!prBranch.trim()} onClick={createGithubBranch}><GitBranch size={15}/> {ghWorkingBranch?'Создать другую ветку':'1. Создать ветку'}</button>
                                            <button className="primary-btn" disabled={ghBusy||!prTitle.trim()||!ghWorkingBranch} onClick={createGithubPr}><Github size={15}/> 2. Создать Pull Request</button>
                                        </div>
                                        <small className="muted-note">Рабочая ветка: {ghWorkingBranch || 'не создана'}. Сначала создайте ветку, затем сохраните изменения через редактор файлов, после этого откройте PR. Токену нужны Contents и Pull requests: Read and write.</small>
                                    </div>

                                    <div className="repo-browser">

                                        <div className="repo-files">

                                            <div className="repo-path">

                                                <button onClick={() => loadTree('')}>
                                                    Корень
                                                </button>

                                                {ghPath && ` / ${ghPath}`}

                                            </div>


                                            {ghItems.map((item: any) => (

                                                <button
                                                    className="repo-item"
                                                    key={item.path}
                                                    onClick={() =>
                                                        item.type === 'dir'
                                                            ? loadTree(item.path)
                                                            : openGithubFile(item.path)
                                                    }
                                                >

                                                    {item.type === 'dir'
                                                        ? <FolderGit2 size={15} />
                                                        : <FileCode2 size={15} />
                                                    }

                                                    {item.name}

                                                    <ChevronRight size={13} />

                                                </button>

                                            ))}


                                            {!ghItems.length && (

                                                <small className="muted-note">
                                                    Папка пуста или файлы не найдены.
                                                </small>

                                            )}

                                        </div>


                                        <div className="repo-editor">

                                            {ghFile ? (

                                                <>

                                                    <div className="editor-title">

                                                        <b>{ghFile}</b>

                                                        <button
                                                            className="icon-btn"
                                                            onClick={() => setGhFile('')}
                                                        >
                                                            <X size={15} />
                                                        </button>

                                                    </div>


                                                    <textarea
                                                        className="code-editor"
                                                        value={ghContent}
                                                        onChange={event => setGhContent(event.target.value)}
                                                        spellCheck={false}
                                                    />


                                                    <input
                                                        className="commit-input"
                                                        value={ghCommit}
                                                        onChange={event => setGhCommit(event.target.value)}
                                                        placeholder="Сообщение коммита"
                                                    />


                                                    <button
                                                        className="primary-btn"
                                                        disabled={ghBusy}
                                                        onClick={saveGithubFile}
                                                    >
                                                        <Save size={15} />
                                                        Сохранить и создать commit
                                                    </button>

                                                </>

                                            ) : (

                                                <div className="empty-state compact">

                                                    <FileCode2 size={25} />

                                                    <b>
                                                        Выберите файл
                                                    </b>

                                                    <span>
                                                        Содержимое файла появится здесь.
                                                    </span>

                                                </div>

                                            )}

                                        </div>

                                    </div>

                                </>

                            )}

                        </div>

                    </section>

                )}


                {/* NOTES */}
                {page === 'notes' && (
                    <section className="workspace">
                        <div className="workspace-heading"><div className="workspace-icon"><BookOpen/></div><div><div className="eyebrow">ЛИЧНАЯ БИБЛИОТЕКА</div><h1>Мои <span>заметки</span></h1><p>Заметки хранятся локально в браузере на этом устройстве.</p></div></div>
                        <div className="notes-layout">
                            <div className="glass-card notes-list">
                                <div className="notes-list-head"><b>Все заметки · {notes.length}</b><button className="secondary-btn" onClick={createNote}><Plus size={14}/> Новая</button></div>
                                {notes.map(note => <button className={activeNote===note.id?'note-row selected':'note-row'} key={note.id} onClick={()=>openNote(note)}><Bookmark size={15}/><span><b>{note.title}</b><small>{new Date(note.updated).toLocaleString('ru-RU')}</small></span><ChevronRight size={14}/></button>)}
                                {!notes.length && <div className="empty-state"><BookOpen/><b>Здесь пока пусто</b><span>Создайте первую заметку.</span></div>}
                            </div>
                            <div className="glass-card note-editor">
                                <input className="note-title-input" value={noteTitle} onChange={e=>setNoteTitle(e.target.value)} placeholder="Название заметки"/>
                                <textarea className="note-body-input" value={noteBody} onChange={e=>setNoteBody(e.target.value)} placeholder="Запишите сюда идею, план, список задач или важную мысль..."/>
                                <div className="note-actions"><button className="primary-btn" onClick={saveNote}><Save size={15}/> Сохранить заметку</button>{activeNote && <button className="secondary-btn danger-btn" onClick={()=>deleteNote(activeNote)}><Trash2 size={14}/> Удалить</button>}</div>
                            </div>
                        </div>
                    </section>
                )}

                {/* TOOLS */}
                {page === 'tools' && (
                    <section className="workspace">
                        <div className="workspace-heading"><div className="workspace-icon"><WandSparkles/></div><div><div className="eyebrow">ПРОДУКТИВНОСТЬ И ТВОРЧЕСТВО</div><h1>Умные <span>инструменты</span></h1><p>Небольшие инструменты, которые помогают работать быстрее.</p></div></div>
                        <div className="tools-grid">
                            <div className="glass-card focus-card"><div className="tool-heading"><Clock3/><div><b>Фокус-сессия</b><small>Таймер для спокойной продуктивной работы</small></div></div><div className="focus-time">{String(focusMinutes).padStart(2,'0')}:{String(focusSeconds).padStart(2,'0')}</div><div className="focus-presets">{[15,25,45,60].map(n=><button className={focusMinutes===n&&!focusRunning?'selected':''} key={n} onClick={()=>{setFocusRunning(false);setFocusMinutes(n);setFocusSeconds(0);}}>{n} мин</button>)}</div><div className="focus-actions"><button className="primary-btn" onClick={()=>setFocusRunning(v=>!v)}>{focusRunning?'Пауза':'Старт'} <Play size={14}/></button><button className="secondary-btn" onClick={resetFocus}>Сбросить</button></div></div>
                            <div className="glass-card"><div className="tool-heading"><Mic/><div><b>Голосовой ввод</b><small>Надиктуйте сообщение вместо печати</small></div></div><p className="tool-description">Голосовой ввод использует возможности браузера. Поддержка зависит от устройства и браузера.</p><button className="primary-btn" onClick={()=>{setPage('chat');setTimeout(startVoiceInput,100);}}><Mic size={15}/> {listening?'Слушаю...':'Начать диктовку'}</button></div>
                            <div className="glass-card"><div className="tool-heading"><Volume2/><div><b>Озвучивание</b><small>Прослушивайте ответы Штурмана</small></div></div><p className="tool-description">Выберите последний ответ в чате и нажмите «Озвучить». Используется встроенный синтез речи устройства.</p><button className="secondary-btn" onClick={()=>{const last=[...messages].reverse().find(m=>m.role==='assistant'&&m.content);if(last)speakText(last.content);else setNotice('Сначала получите ответ в чате.');}}><Volume2 size={15}/> {speaking?'Остановить':'Озвучить последний ответ'}</button></div>
                            <div className="glass-card"><div className="tool-heading"><Keyboard/><div><b>Быстрые команды</b><small>Готовые запросы для частых задач</small></div></div><div className="template-list">{['Составь пошаговый план проекта с этапами и сроками.','Объясни тему простыми словами и приведи 3 примера.','Проверь этот код, найди ошибки и предложи исправления.','Сделай краткое резюме текста и выдели главное.','Придумай 10 необычных идей для моего проекта.'].map((t,i)=><button key={i} onClick={()=>useTemplate(t)}><span>{t}</span><ArrowUp size={14}/></button>)}</div></div>
                        </div>
                    </section>
                )}

                {/* SETTINGS */}

                {page === 'settings' && (

                    <section className="workspace">

                        <div className="workspace-heading">

                            <div className="workspace-icon">
                                <Settings2 />
                            </div>

                            <div>
                                <div className="eyebrow">
                                    ПЕРСОНАЛИЗАЦИЯ
                                </div>

                                <h1>
                                    Настройки Штурмана
                                </h1>

                                <p>
                                    Управляйте поведением и внешним видом приложения.
                                </p>
                            </div>

                        </div>


                        <div className="glass-card settings-card">

                            <div className="setting-line">

                                <div>
                                    <b>Модель</b>

                                    <small>
                                        Модель, настроенная на backend
                                    </small>
                                </div>

                                <span className="setting-value">
                                    Штурман AI
                                </span>

                            </div>


                            <div className="setting-line">

                                <div>
                                    <b>Температура</b>

                                    <small>
                                        Больше — креативнее, меньше — точнее
                                    </small>
                                </div>

                                <strong>
                                    {temperature.toFixed(1)}
                                </strong>

                            </div>


                            <input
                                className="range"
                                type="range"
                                min="0"
                                max="2"
                                step="0.1"
                                value={temperature}
                                onChange={event =>
                                    setTemperature(Number(event.target.value))
                                }
                            />


                            <div className="setting-line">

                                <div>
                                    <b>Оформление</b>

                                    <small>
                                        Переключить тему интерфейса
                                    </small>
                                </div>


                                <button
                                    className="secondary-btn"
                                    onClick={() => setDark(value => !value)}
                                >

                                    {dark
                                        ? <Sun size={15} />
                                        : <Moon size={15} />
                                    }

                                    {dark
                                        ? 'Светлая тема'
                                        : 'Тёмная тема'
                                    }

                                </button>

                            </div>


                            <div className="setting-line">

                                <div>
                                    <b>GitHub</b>

                                    <small>
                                        {ghConnected
                                            ? `Подключён: ${ghRepo}`
                                            : 'Репозиторий не подключён'
                                        }
                                    </small>
                                </div>


                                <button
                                    className="secondary-btn"
                                    onClick={() => setPage('plugins')}
                                >
                                    Открыть плагины
                                </button>

                            </div>

                        </div>

                    </section>

                )}

                {commandOpen && (
                    <div className="command-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setCommandOpen(false); }}>
                        <div className="command-panel">
                            <div className="command-heading"><Command size={17}/><span>Быстрые команды</span><kbd>ESC</kbd></div>
                            <button onClick={() => { setPage('chat'); setCommandOpen(false); setTimeout(() => inputRef.current?.focus(), 80); }}><MessageSquare size={16}/><span>Открыть чат</span><kbd>↵</kbd></button>
                            <button onClick={() => { newChat(); setCommandOpen(false); }}><Plus size={16}/><span>Новый диалог</span></button>
                            <button onClick={() => { setPage('studio'); setCommandOpen(false); }}><Layers3 size={16}/><span>Рабочий центр</span></button>
                            <button onClick={() => { setPage('images'); setCommandOpen(false); }}><ImageIcon size={16}/><span>Создать изображение</span></button>
                            <button onClick={() => { setPage('web'); setCommandOpen(false); }}><ExternalLink size={16}/><span>Прочитать ссылку</span></button>
                            <button onClick={() => { setPage('plugins'); setCommandOpen(false); }}><Puzzle size={16}/><span>Плагины и GitHub</span></button>
                            <button onClick={() => { setDark(value => !value); setCommandOpen(false); }}><Sun size={16}/><span>Переключить тему</span></button>
                            <div className="command-foot">Подсказка: нажмите Ctrl + K из любого раздела</div>
                        </div>
                    </div>
                )}
            </main>


            {/* NOTIFICATIONS */}

            {notice && (

                <button
                    className="toast"
                    onClick={() => setNotice('')}
                >

                    {notice}

                    <X size={14} />

                </button>

            )}

        </div>

    );
}