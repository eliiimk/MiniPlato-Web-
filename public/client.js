// === MiniPlato Web - client.js (aligné avec server.js) ===
const socket = io();

let myId = null;
let myName = null;
let currentRoom = null;

// UI refs
const login = document.getElementById('login');
const lobby = document.getElementById('lobby');
const roomView = document.getElementById('roomView');
const roomsDiv = document.getElementById('rooms');
const joinBtn = document.getElementById('joinBtn');
const guestBtn = document.getElementById('guestBtn');
const rname = document.getElementById('rname');
const gtype = document.getElementById('gtype');
const maxp = document.getElementById('maxp');
const createBtn = document.getElementById('createRoom');
const roomName = document.getElementById('roomName');
const roomMeta = document.getElementById('roomMeta');
const playersList = document.getElementById('playersList');
const leaveBtn = document.getElementById('leaveRoom');
const startBtn = document.getElementById('startGame');
const gameArea = document.getElementById('gameArea');

// ---- Auth ----
joinBtn.onclick = () => {
  const username = document.getElementById('username').value.trim() || 'Player';
  socket.emit('auth:join', { username }, (res) => {
    if (res?.ok) {
      myId = res.playerId; myName = username;
      showLobby();
      loadRooms();
    }
  });
};

guestBtn.onclick = () => {
  const username = 'Guest' + Math.floor(Math.random()*1000);
  socket.emit('auth:join', { username }, (res) => {
    if (res?.ok) {
      myId = res.playerId; myName = username;
      showLobby();
      loadRooms();
    }
  });
};

function showLobby(){
  login.style.display='none';
  lobby.style.display='block';
  roomView.style.display='none';
}

// ---- Lobby (list & create) ----
function loadRooms(){
  socket.emit('lobby:list_rooms', {}, (res) => renderRooms(res?.rooms || []));
}

function renderRooms(rooms){
  roomsDiv.innerHTML = '';
  rooms.forEach(r=>{
    const el = document.createElement('div');
    el.className='room-item';
    el.innerHTML = `
      <div>
        <strong>${r.name}</strong> — ${r.gameType}
        <span class="muted">(${r.players}/${r.maxPlayers})</span>
      </div>
      <button class="small" onclick="joinRoom('${r.id}')">Rejoindre</button>
    `;
    roomsDiv.appendChild(el);
  });
}

window.joinRoom = (roomId) => {
  socket.emit('room:join', { roomId }, (res) => {
    if (res?.ok) openRoom(res.room);
    else alert(res?.message || 'Impossible de rejoindre le salon');
  });
};

createBtn.onclick = () => {
  const data = {
    name: rname.value || 'Salon',
    gameType: gtype.value,
    maxPlayers: parseInt(maxp.value)||2
  };
  socket.emit('lobby:create_room', data, (res) => {
    if (res?.ok) openRoom(res.room);
    else alert(res?.message || 'Création échouée');
  });
};

// mises à jour push du serveur
socket.on('lobby:rooms', (rooms) => renderRooms(rooms));

// ---- Room ----
function openRoom(room){
  currentRoom = room;
  lobby.style.display='none';
  roomView.style.display='block';
  roomName.textContent = room.name;
  roomMeta.textContent = room.gameType;
  renderPlayers(room.players);
  gameArea.innerHTML = '';
}

function renderPlayers(players){
  // côté serveur, on envoie souvent [{id, username}, ...]
  const list = Array.isArray(players) && players.length && typeof players[0] === 'object'
    ? players.map(p=>p.username||p.id)
    : (players||[]);
  playersList.textContent = 'Joueurs: ' + list.join(', ');
}

leaveBtn.onclick = () => {
  socket.emit('room:leave', {}, (res) => {
    if (res?.ok){
      currentRoom = null;
      roomView.style.display='none';
      lobby.style.display='block';
      loadRooms();
    }
  });
};

startBtn.onclick = () => {
  socket.emit('room:start_game', {}, (res) => {
    if (!res?.ok) alert(res?.message || 'Démarrage impossible (host uniquement ?)');
  });
};

socket.on('room:state', ({ room, players }) => {
  if (!room) return;
  currentRoom = room;
  roomName.textContent = room.name;
  roomMeta.textContent = room.gameType + (room.status ? ` • ${room.status}` : '');
  renderPlayers(players || room.players);
});

// ---- Game ----
socket.on('game:state', ({ gameState }) => {
  if (!currentRoom) return;
  renderGame(currentRoom.gameType, gameState);
});

function renderGame(gameType, gs){
  gameArea.innerHTML='';
  if (!gs) return;

  // Tic-Tac-Toe
  if (gameType==='tictactoe'){
    const grid = document.createElement('div');
    grid.style.display='grid'; grid.style.gridTemplateColumns='repeat(3,80px)'; grid.style.gap='8px';
    gs.board.forEach((cell,i)=>{
      const c = document.createElement('button');
      c.className='cell'; c.style.width=c.style.height='80px'; c.style.fontSize='32px';
      c.textContent = cell || '';
      c.onclick = () => socket.emit('game:action', { type:'move', payload:{ index:i } }, ()=>{});
      grid.appendChild(c);
    });
    gameArea.appendChild(grid);
    if (gs.status==='finished'){
      const d = document.createElement('div');
      d.style.marginTop='10px';
      d.textContent = gs.winner ? (gs.winner===myId ? 'Vous avez gagné 🎉' : 'Un joueur a gagné') : 'Égalité';
      gameArea.appendChild(d);
    }
  }

  // Puissance 4 (Version corrigée)
  if (gameType === 'puissance4') {
    const grid = document.createElement('div');
    grid.className = 'p4-grid';
    // Style pour s'assurer que la grille s'affiche bien en 7 colonnes
    grid.style.display = 'grid';
    grid.style.gridTemplateColumns = 'repeat(7, 50px)'; 
    grid.style.gap = '5px';

    for (let r = 0; r < gs.rows; r++) {
      for (let c = 0; c < gs.cols; c++) {
        const cell = document.createElement('div');
        cell.className = 'p4-cell';
        cell.style.width = '50px';
        cell.style.height = '50px';
        cell.style.border = '1px solid #ccc';
        cell.style.borderRadius = '50%'; // Pour faire des cases rondes
        
        const val = gs.grid[r][c];
        if (val) {
          const piece = document.createElement('div');
          piece.className = 'p4-piece';
          piece.style.width = '100%';
          piece.style.height = '100%';
          piece.style.borderRadius = '50%';
          piece.style.background = val === 'R' ? '#ef4444' : '#f59e0b'; // Rouge ou Jaune
          cell.appendChild(piece);
        }

        // On rend TOUTE la cellule cliquable, peu importe la ligne
        cell.style.cursor = 'pointer';
        cell.onclick = () => {
          socket.emit('game:action', { type: 'drop', payload: { col: c } }, (res) => {
            if (!res.ok) console.log(res.message); // Affiche "column full" ou "not your turn"
          });
        };
        
        grid.appendChild(cell);
      }
    }
    gameArea.appendChild(grid);
    
    // Message de fin
    if (gs.status === 'finished') {
      const d = document.createElement('div');
      d.style.marginTop = '10px';
      d.style.fontWeight = 'bold';
      d.textContent = gs.winner ? (gs.winner === myId ? 'Vous avez gagné 🎉' : 'L\'adversaire a gagné !') : 'Égalité';
      gameArea.appendChild(d);
    }
  }

  // Papier-Feuille-Ciseaux
  if (gameType==='rps'){
    const wrap = document.createElement('div');
    const title = document.createElement('h3'); title.textContent='Choisis ton coup :'; wrap.appendChild(title);
    ['rock','paper','scissors'].forEach(choice=>{
      const b = document.createElement('button'); b.textContent = choice;
      b.onclick = () => socket.emit('game:action', { type:'choice', payload:{ choice } }, ()=>{});
      wrap.appendChild(b);
    });
    gameArea.appendChild(wrap);
    if (gs.status==='finished'){
      const d = document.createElement('div'); d.style.marginTop='10px';
      d.textContent = gs.winner ? (gs.winner===myId ? 'Vous avez gagné 🎉' : 'Un joueur a gagné') : 'Égalité';
      gameArea.appendChild(d);
    }
  }
}

// Sélecteur rapide via les cartes visuelles
document.querySelectorAll('.plato-card').forEach(el=>{
  el.addEventListener('click', ()=> { gtype.value = el.dataset.game; });
});

const btnLobby = document.getElementById('btnLobby');
const btnProfile = document.getElementById('btnProfile');

// Retour au lobby depuis n'importe où (si on est connecté)
btnLobby.onclick = () => {
  if (myId) {
    showLobby();
  } else {
    login.style.display = 'flex';
    lobby.style.display = 'none';
    roomView.style.display = 'none';
  }
};

// Affichage du profil (Historique)
btnProfile.onclick = () => {
  if (!myId) return alert("Connectez-vous d'abord");
  
  lobby.style.display = 'none';
  roomView.style.display = 'none';
  login.style.display = 'none';
  
  // On réutilise gameArea pour afficher le profil
  roomView.style.display = 'block'; 
  roomName.textContent = "Mon Profil";
  roomMeta.textContent = "Historique des parties";
  gameArea.innerHTML = "<h3>Chargement de l'historique...</h3>";
  
  // Demander l'historique au serveur
  socket.emit('game:get_history', {}, (res) => {
    if (res.ok) {
      renderHistory(res.history);
    }
  });
};

function renderHistory(history) {
  gameArea.innerHTML = '';
  if (history.length === 0) {
    gameArea.innerHTML = "<p>Aucune partie enregistrée pour le moment.</p>";
    return;
  }
  const list = document.createElement('div');
  history.forEach(h => {
    const item = document.createElement('div');
    item.style.padding = "10px";
    item.style.borderBottom = "1px solid #334155";
    item.innerHTML = `<strong>${h.game}</strong> : ${h.winner === myId ? 'Victoire 🎉' : (h.winner ? 'Défaite 🏁' : 'Égalité')} <small class="muted">(${new Date(h.date).toLocaleTimeString()})</small>`;
    list.appendChild(item);
  });
  gameArea.appendChild(list);
}