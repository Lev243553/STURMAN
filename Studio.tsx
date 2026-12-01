import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight, BookOpen, CalendarClock, CheckCircle2, Circle, Download,
  FolderKanban, Layers3, ListTodo, Plus, Search, Sparkles, Target,
  Trash2, Upload
} from 'lucide-react';
import './studio.css';

type Task = { id: string; title: string; done: boolean; priority: 'low' | 'normal' | 'high'; due: string; projectId: string; created: number };
type Project = { id: string; name: string; description: string; color: string; created: number };
type Prompt = { title: string; category: string; description: string; text: string };

const STORAGE = 'shturman.studio.v1';
const id = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const starterPrompts: Prompt[] = [
  { title: 'Разобрать сложную тему', category: 'Обучение', description: 'Объяснение от простого к сложному', text: 'Объясни тему «[ТЕМА]» от базовых понятий до продвинутого уровня. Дай наглядные примеры, аналогии, типичные ошибки и короткую проверку понимания.' },
  { title: 'План проекта', category: 'Работа', description: 'План с этапами, сроками и рисками', text: 'Составь реалистичный план проекта «[НАЗВАНИЕ]»: цель, результат, этапы, задачи, зависимости, сроки, риски и критерии готовности. Отдели факты от предположений.' },
  { title: 'Ревью кода', category: 'Разработка', description: 'Поиск багов и улучшений', text: 'Проведи строгое code review этого кода. Ищи ошибки, уязвимости, проблемы производительности и поддержки. Для каждой находки укажи важность, место, последствия и конкретное исправление.' },
  { title: 'Исследование темы', category: 'Исследование', description: 'Структурированный аналитический обзор', text: 'Подготовь глубокое исследование темы «[ТЕМА]». Сначала сформулируй вопросы, затем разложи тему на разделы, укажи спорные места, ограничения и что нужно дополнительно проверить.' },
  { title: 'Подготовка презентации', category: 'Творчество', description: 'Сценарий сильной презентации', text: 'Создай сценарий презентации на тему «[ТЕМА]» для аудитории [АУДИТОРИЯ]. Для каждого слайда дай заголовок, главную мысль, короткий текст и идею визуала.' },
  { title: 'Улучшить текст', category: 'Творчество', description: 'Ясно, живо и без воды', text: 'Отредактируй следующий текст: сохрани смысл и факты, убери повторы и канцелярит, сделай формулировки ясными и естественными. После версии перечисли ключевые изменения.\n\n[ТЕКСТ]' },
  { title: 'Найти корень проблемы', category: 'Разработка', description: 'Диагностика по симптомам и логам', text: 'Помоги диагностировать проблему. Не угадывай: перечисли вероятные причины по приоритету, объясни как проверить каждую и предложи самый короткий безопасный путь к исправлению. Данные: [ЛОГИ/СИМПТОМЫ]' },
  { title: 'Принять решение', category: 'Работа', description: 'Сравнить варианты по критериям', text: 'Помоги принять решение между вариантами: [ВАРИАНТЫ]. Сначала уточни критерии, затем сравни стоимость, пользу, риски, обратимость и долгосрочные последствия. В конце дай рекомендацию с аргументами.' }
];

function loadWorkspace() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE) || '{}');
    return {
      tasks: Array.isArray(value.tasks) ? value.tasks as Task[] : [],
      projects: Array.isArray(value.projects) ? value.projects as Project[] : []
    };
  } catch { return { tasks: [], projects: [] }; }
}

export default function Studio({ onUsePrompt }: { onUsePrompt: (text: string) => void }) {
  const initial = useMemo(loadWorkspace, []);
  const [tasks, setTasks] = useState<Task[]>(initial.tasks);
  const [projects, setProjects] = useState<Project[]>(initial.projects);
  const [tab, setTab] = useState<'overview' | 'tasks' | 'projects' | 'prompts'>('overview');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<Task['priority']>('normal');
  const [taskDue, setTaskDue] = useState('');
  const [taskProject, setTaskProject] = useState('');
  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'open' | 'done'>('all');
  const [notice, setNotice] = useState('');
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => { localStorage.setItem(STORAGE, JSON.stringify({ tasks, projects })); }, [tasks, projects]);

  const openTasks = tasks.filter(task => !task.done);
  const doneTasks = tasks.filter(task => task.done);
  const dueSoon = openTasks.filter(task => task.due && task.due <= new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10));
  const visibleTasks = tasks.filter(task => filter === 'all' || (filter === 'open' ? !task.done : task.done))
    .filter(task => !query || task.title.toLowerCase().includes(query.toLowerCase()));

  function addTask(event: FormEvent) {
    event.preventDefault();
    if (!taskTitle.trim()) return;
    setTasks(prev => [{ id: id(), title: taskTitle.trim(), done: false, priority: taskPriority, due: taskDue, projectId: taskProject, created: Date.now() }, ...prev]);
    setTaskTitle(''); setTaskDue('');
    setNotice('Задача добавлена');
    window.setTimeout(() => setNotice(''), 2200);
  }

  function addProject(event: FormEvent) {
    event.preventDefault();
    if (!projectName.trim()) return;
    const project: Project = { id: id(), name: projectName.trim(), description: projectDescription.trim(), color: ['violet', 'blue', 'mint', 'rose'][projects.length % 4], created: Date.now() };
    setProjects(prev => [project, ...prev]);
    setProjectName(''); setProjectDescription('');
    setNotice('Проект создан');
    window.setTimeout(() => setNotice(''), 2200);
  }

  function exportWorkspace() {
    const payload = { app: 'SHTURMAN', version: 1, exportedAt: new Date().toISOString(), tasks, projects };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = 'shturman-workspace.json'; anchor.click();
    URL.revokeObjectURL(url);
  }

  async function importWorkspace(file?: File) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'SHTURMAN' || !Array.isArray(data.tasks) || !Array.isArray(data.projects)) throw new Error('Файл не похож на резервную копию Штурмана');
      setTasks(data.tasks); setProjects(data.projects);
      setNotice('Рабочее пространство восстановлено');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Не удалось импортировать файл'); }
    if (importRef.current) importRef.current.value = '';
    window.setTimeout(() => setNotice(''), 3500);
  }

  const promptResults = starterPrompts.filter(prompt => !query || `${prompt.title} ${prompt.category} ${prompt.description}`.toLowerCase().includes(query.toLowerCase()));

  return <section className="workspace studio-workspace">
    <div className="studio-hero">
      <div className="studio-hero-copy">
        <div className="eyebrow">SHTURMAN WORKSPACE · 5.0</div>
        <h1>Центр <span>управления</span></h1>
        <p>Проекты, задачи и готовые AI-сценарии — в одном рабочем пространстве.</p>
        <div className="studio-hero-actions">
          <button className="studio-primary" onClick={() => setTab('tasks')}><Plus size={16}/> Новая задача</button>
          <button className="studio-glass-button" onClick={exportWorkspace}><Download size={15}/> Экспорт данных</button>
          <button className="studio-glass-button" onClick={() => importRef.current?.click()}><Upload size={15}/> Импорт</button>
          <input ref={importRef} hidden type="file" accept="application/json,.json" onChange={event => importWorkspace(event.target.files?.[0])}/>
        </div>
      </div>
      <div className="studio-hero-orb"><div><Sparkles size={34}/></div></div>
    </div>

    <div className="studio-metrics">
      <article><span><ListTodo size={17}/></span><b>{openTasks.length}</b><small>активных задач</small></article>
      <article><span><CheckCircle2 size={17}/></span><b>{doneTasks.length}</b><small>выполнено</small></article>
      <article><span><FolderKanban size={17}/></span><b>{projects.length}</b><small>проектов</small></article>
      <article><span><CalendarClock size={17}/></span><b>{dueSoon.length}</b><small>срок в ближайшие 48 ч</small></article>
    </div>

    <div className="studio-tabs">
      {([['overview','Обзор'],['tasks','Задачи'],['projects','Проекты'],['prompts','AI-библиотека']] as const).map(([key,label]) =>
        <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>
      )}
      <div className="studio-tab-spacer"/>
      <button className="studio-icon-button" title="Экспорт" onClick={exportWorkspace}><Download size={15}/></button>
      <button className="studio-icon-button" title="Импорт" onClick={() => importRef.current?.click()}><Upload size={15}/></button>
    </div>

    {tab === 'overview' && <div className="studio-columns">
      <div className="studio-panel">
        <div className="studio-panel-heading"><div><div className="eyebrow">НА СЕГОДНЯ</div><h2>Рабочий фокус</h2></div><button onClick={() => setTab('tasks')}>Все задачи <ArrowRight size={14}/></button></div>
        {openTasks.slice(0, 5).map(task => <button className="studio-task-row" key={task.id} onClick={() => setTab('tasks')}><Circle size={16}/><span>{task.title}<small>{task.due ? `Срок: ${task.due}` : 'Без срока'}</small></span><i className={`priority ${task.priority}`}/></button>)}
        {!openTasks.length && <div className="studio-empty"><Target size={25}/><b>Чистый лист</b><span>Добавьте первую задачу — Штурман поможет держать курс.</span></div>}
        <button className="studio-add-inline" onClick={() => setTab('tasks')}><Plus size={15}/> Добавить задачу</button>
      </div>
      <div className="studio-panel">
        <div className="studio-panel-heading"><div><div className="eyebrow">ВАШИ НАПРАВЛЕНИЯ</div><h2>Проекты</h2></div><button onClick={() => setTab('projects')}>Управление <ArrowRight size={14}/></button></div>
        {projects.slice(0, 4).map(project => {
          const items = tasks.filter(task => task.projectId === project.id);
          const completed = items.filter(task => task.done).length;
          const percent = items.length ? Math.round(completed / items.length * 100) : 0;
          return <div className="studio-project-row" key={project.id}><div className={`project-dot ${project.color}`}/><div><b>{project.name}</b><small>{completed} из {items.length} задач</small><div className="studio-progress"><i style={{ width: `${percent}%` }}/></div></div><strong>{percent}%</strong></div>;
        })}
        {!projects.length && <div className="studio-empty"><Layers3 size={25}/><b>Пока нет проектов</b><span>Создайте проект и объедините связанные задачи.</span></div>}
        <button className="studio-add-inline" onClick={() => setTab('projects')}><Plus size={15}/> Создать проект</button>
      </div>
    </div>}

    {tab === 'tasks' && <div className="studio-panel studio-full-panel">
      <div className="studio-panel-heading"><div><div className="eyebrow">ПЛАНИРОВАНИЕ</div><h2>Задачи</h2></div><span className="studio-count">{openTasks.length} активных</span></div>
      <form className="studio-task-form" onSubmit={addTask}>
        <input value={taskTitle} onChange={event => setTaskTitle(event.target.value)} placeholder="Что нужно сделать?" maxLength={180}/>
        <select value={taskPriority} onChange={event => setTaskPriority(event.target.value as Task['priority'])}><option value="low">Низкий приоритет</option><option value="normal">Обычный</option><option value="high">Высокий</option></select>
        <input aria-label="Срок выполнения" type="date" value={taskDue} onChange={event => setTaskDue(event.target.value)}/>
        <select value={taskProject} onChange={event => setTaskProject(event.target.value)}><option value="">Без проекта</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select>
        <button className="studio-primary" type="submit" disabled={!taskTitle.trim()}><Plus size={15}/> Добавить</button>
      </form>
      <div className="studio-list-toolbar">
        <div className="studio-filter-pills">{(['all','open','done'] as const).map(value => <button key={value} className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>{value === 'all' ? 'Все' : value === 'open' ? 'Активные' : 'Готовые'}</button>)}</div>
        <label className="studio-search"><Search size={14}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Найти задачу"/></label>
      </div>
      <div className="studio-task-list">
        {visibleTasks.map(task => <div className={`studio-task-item ${task.done ? 'is-done' : ''}`} key={task.id}>
          <button className="studio-check" aria-label={task.done ? 'Вернуть в активные' : 'Отметить выполненной'} onClick={() => setTasks(prev => prev.map(item => item.id === task.id ? { ...item, done: !item.done } : item))}>{task.done ? <CheckCircle2/> : <Circle/>}</button>
          <div className="studio-task-main"><b>{task.title}</b><small>{task.projectId ? projects.find(project => project.id === task.projectId)?.name || 'Проект удалён' : 'Личная задача'}{task.due ? ` · ${task.due}` : ''}</small></div>
          <span className={`studio-priority ${task.priority}`}>{task.priority === 'high' ? 'Высокий' : task.priority === 'low' ? 'Низкий' : 'Обычный'}</span>
          <button className="studio-delete" aria-label="Удалить задачу" onClick={() => setTasks(prev => prev.filter(item => item.id !== task.id))}><Trash2 size={15}/></button>
        </div>)}
        {!visibleTasks.length && <div className="studio-empty"><ListTodo size={24}/><b>Ничего не найдено</b><span>Создайте задачу или измените фильтр.</span></div>}
      </div>
    </div>}

    {tab === 'projects' && <div className="studio-projects-view">
      <div className="studio-panel">
        <div className="studio-panel-heading"><div><div className="eyebrow">ОРГАНИЗАЦИЯ</div><h2>Новый проект</h2></div><FolderKanban size={20}/></div>
        <form className="studio-project-form" onSubmit={addProject}><input value={projectName} onChange={event => setProjectName(event.target.value)} placeholder="Название проекта" maxLength={70}/><input value={projectDescription} onChange={event => setProjectDescription(event.target.value)} placeholder="Краткое описание (необязательно)" maxLength={180}/><button className="studio-primary" type="submit" disabled={!projectName.trim()}><Plus size={15}/> Создать проект</button></form>
      </div>
      <div className="studio-project-grid">{projects.map(project => {
        const items = tasks.filter(task => task.projectId === project.id);
        const completed = items.filter(task => task.done).length;
        const percent = items.length ? Math.round(completed / items.length * 100) : 0;
        return <article className="studio-project-card" key={project.id}><div className={`project-dot large ${project.color}`}/><div className="studio-project-card-head"><h3>{project.name}</h3><button className="studio-delete" aria-label="Удалить проект" onClick={() => { setProjects(prev => prev.filter(item => item.id !== project.id)); setTasks(prev => prev.map(task => task.projectId === project.id ? { ...task, projectId: '' } : task)); }}><Trash2 size={15}/></button></div><p>{project.description || 'Рабочее пространство проекта'}</p><div className="studio-progress"><i style={{ width: `${percent}%` }}/></div><small>{completed} / {items.length} задач выполнено</small></article>;
      })}{!projects.length && <div className="studio-empty"><FolderKanban size={25}/><b>Создайте первый проект</b><span>Проекты помогают держать большие цели и задачи в порядке.</span></div>}</div>
    </div>}

    {tab === 'prompts' && <div className="studio-panel studio-full-panel">
      <div className="studio-panel-heading"><div><div className="eyebrow">БИБЛИОТЕКА СЦЕНАРИЕВ</div><h2>Готовые AI-запросы</h2></div><span className="studio-count">{starterPrompts.length} сценариев</span></div>
      <label className="studio-search studio-prompt-search"><Search size={14}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Поиск по библиотеке"/></label>
      <div className="studio-prompt-grid">{promptResults.map(prompt => <article className="studio-prompt-card" key={prompt.title}><div className="eyebrow">{prompt.category}</div><h3>{prompt.title}</h3><p>{prompt.description}</p><button onClick={() => onUsePrompt(prompt.text)}>Использовать <ArrowRight size={14}/></button></article>)}</div>
    </div>}

    {notice && <div className="studio-notice">{notice}</div>}
  </section>;
}
