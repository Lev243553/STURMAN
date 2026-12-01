import { useMemo, useState } from 'react';
import { Chess, type Square, type Move } from 'chess.js';
import './chess.css';

const glyph: Record<string,string> = {
  wk:'♔', wq:'♕', wr:'♖', wb:'♗', wn:'♘', wp:'♙',
  bk:'♚', bq:'♛', br:'♜', bb:'♝', bn:'♞', bp:'♟'
};
const values: Record<string,number> = {p:1,n:3,b:3,r:5,q:9,k:0};
const labels: Record<string,string> = { w:'Белые', b:'Чёрные' };

function tagFor(move: Move) {
  if (move.san.includes('#')) return {tag:'!!', title:'Мат!', detail:'Ход завершает партию матом.'};
  if (move.san.includes('+')) return {tag:'!', title:'Сильный ход', detail:'Ход с шахом — сопернику нужно отвечать на угрозу королю.'};
  if (move.captured) return {tag:'!', title:'Выигрыш материала', detail:'Вы забрали фигуру соперника.'};
  if (move.promotion) return {tag:'!!', title:'Превращение пешки', detail:'Пешка превратилась в более сильную фигуру.'};
  return {tag:'·', title:'Ход сделан', detail:'Это предварительная оценка по тактическим признакам, не анализ Stockfish.'};
}

export default function ChessPage() {
  const [game,setGame] = useState(() => new Chess());
  const [selected,setSelected] = useState<Square|null>(null);
  const [lastMove,setLastMove] = useState<Move|null>(null);
  const [comment,setComment] = useState('Партия готова. Вы играете белыми — сделайте первый ход.');
  const [tag,setTag] = useState('—');
  const [busy,setBusy] = useState(false);
  const [voiceBusy,setVoiceBusy] = useState(false);
  const [difficulty,setDifficulty] = useState('normal');
  const [history,setHistory] = useState<string[]>([]);
  const board = game.board();
  const targets = useMemo(() => selected ? game.moves({square:selected,verbose:true}).map(m=>m.to) : [], [game,selected]);

  function announce(move: Move) {
    const rating = tagFor(move);
    setTag(rating.tag);
    setComment(`${rating.title}: ${move.color === 'w' ? 'Белые' : 'Чёрные'} ${move.san}. ${rating.detail}`);
  }
  function applyMove(from:Square,to:Square) {
    try {
      const next = new Chess(game.fen());
      const move = next.move({from,to,promotion:'q'});
      if (!move) return false;
      setGame(next); setLastMove(move); setSelected(null);
      setHistory(h=>[...h,move.san]); announce(move);
      if(next.isGameOver()) setComment(next.isCheckmate() ? 'Мат! Партия завершена.' : 'Партия завершена вничью.');
      return true;
    } catch { return false; }
  }
  function computerMove(current:Chess) {
    if(current.isGameOver() || current.turn() !== 'b') return;
    const legal = current.moves({verbose:true});
    if(!legal.length) return;
    const scored = legal.map(m => ({m,score:(m.captured ? values[m.captured] * 10 : 0) + (m.san.includes('+') ? 3 : 0) + Math.random()*(difficulty==='hard'?1:8)}));
    scored.sort((a,b)=>b.score-a.score);
    const chosen = difficulty==='easy' ? legal[Math.floor(Math.random()*legal.length)] : scored[0].m;
    const next = new Chess(current.fen());
    const move = next.move({from:chosen.from,to:chosen.to,promotion:'q'});
    if(move){setGame(next);setLastMove(move);setHistory(h=>[...h,move.san]);announce(move);if(next.isGameOver())setComment(next.isCheckmate()?'Мат. Компьютер выиграл.':'Партия завершена вничью.');}
  }
  function clickSquare(square:Square) {
    if(game.turn()!=='w' || game.isGameOver() || busy) return;
    const piece = game.get(square);
    if(selected && targets.includes(square)) {
      try {
        const next = new Chess(game.fen());
        const move = next.move({from:selected,to:square,promotion:'q'});
        if(!move) return;
        setGame(next); setLastMove(move); setSelected(null);
        setHistory(h=>[...h,move.san]); announce(move);
        if(next.isGameOver()) {
          setComment(next.isCheckmate() ? 'Мат! Партия завершена.' : 'Партия завершена вничью.');
        } else {
          window.setTimeout(() => computerMove(new Chess(next.fen())), 280);
        }
        return;
      } catch { setSelected(null); return; }
    }
    setSelected(piece?.color==='w' ? square : null);
  }
  function newGame(){setGame(new Chess());setSelected(null);setLastMove(null);setHistory([]);setTag('—');setComment('Новая партия. Вы играете белыми.');(window as any).__shturmanChessFen=null;}
  function undo(){if(history.length<2)return;const next=new Chess();const sans=history.slice(0,-2);sans.forEach(s=>next.move(s));setGame(next);setHistory(sans);setSelected(null);setLastMove(null);setComment('Последние два хода отменены.');setTag('—');}
  async function speak(){if(voiceBusy)return;setVoiceBusy(true);try{const res=await fetch((import.meta.env.VITE_API_URL||'').replace(/\/$/,'')+'/api/tts/chess',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:comment})});if(!res.ok)throw new Error((await res.json().catch(()=>({}))).detail||'TTS недоступен');const blob=await res.blob();const audio=new Audio(URL.createObjectURL(blob));audio.onended=()=>URL.revokeObjectURL(audio.src);await audio.play();}catch(e){setComment(e instanceof Error?e.message:'Не удалось озвучить ход.');}finally{setVoiceBusy(false);}}
  const status=game.isCheckmate()?'Мат':game.isDraw()?'Ничья':game.isCheck()?'Шах':`Ход: ${labels[game.turn()]}`;
  return <section className="workspace chess-workspace">
    <div className="workspace-heading"><div className="workspace-icon">♟</div><div><div className="eyebrow">SHTURMAN PLAY</div><h1>Шахматы</h1><p>Партия, разбор ходов и голосовой комментатор.</p></div></div>
    <div className="chess-layout">
      <div className="chess-board-card">
        <div className="chess-board-top"><span className="chess-live"><i/> {status}</span><span className="chess-turn">{game.history().length} полуходов</span></div>
        <div className="chess-board" role="grid" aria-label="Шахматная доска">
          {board.flatMap((row,r)=>row.map((piece,c)=>{
            const square=`${'abcdefgh'[c]}${8-r}` as Square;
            const light=(r+c)%2===0;
            const active=selected===square;
            const recent=lastMove && (lastMove.from===square||lastMove.to===square);
            return <button key={square} className={`chess-square ${light?'light':'dark'} ${active?'selected':''} ${recent?'recent':''} ${targets.includes(square)?'target':''}`} onClick={()=>clickSquare(square)} aria-label={square}>
              {piece && <span className={`chess-piece ${piece.color==='w'?'white-piece':'black-piece'}`}>{glyph[piece.color+piece.type]}</span>}
              {c===0&&<small className="rank">{8-r}</small>}{r===7&&<small className="file">{'abcdefgh'[c]}</small>}
            </button>;
          }))}
        </div>
        <div className="chess-controls"><button className="primary-btn" onClick={newGame}>Новая партия</button><button className="secondary-btn" onClick={undo} disabled={history.length<2}>Отменить ход</button><label>Сложность<select value={difficulty} onChange={e=>setDifficulty(e.target.value)}><option value="easy">Лёгкая</option><option value="normal">Средняя</option><option value="hard">Сложная</option></select></label></div>
      </div>
      <aside className="chess-side">
        <div className="glass-card chess-commentator"><div className="chess-comment-head"><span className="chess-ai-orb">✦</span><div><b>Комментатор Штурмана</b><small>Разбор хода</small></div><strong>{tag}</strong></div><h3>{comment.split(':')[0]}</h3><p>{comment.includes(':')?comment.slice(comment.indexOf(':')+1).trim():comment}</p><button className="primary-btn" onClick={speak} disabled={voiceBusy}>{voiceBusy?'Озвучиваю…':'▶ Озвучить Xiaomi MiMo'}</button><small className="chess-note">Для голоса нужен DEEPINFRA_API_KEY на сервере. Оценки пока предварительные; движок Stockfish не подключён.</small></div>
        <div className="glass-card chess-moves"><div className="chess-panel-title"><b>История партии</b><span>{history.length}</span></div>{history.length?history.map((m,i)=><div className="chess-move-row" key={i}><small>{Math.floor(i/2)+1}{i%2?'…':'.'}</small><span>{m}</span></div>):<div className="chess-empty">Сделайте ход, чтобы начать запись партии.</div>}</div>
      </aside>
    </div>
  </section>;
}
