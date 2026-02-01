// server.js
// MiniPlato backend minimal — Node.js + Express + Socket.IO
// Gère : auth simple, lobby, rooms, jeux : tictactoe, puissance4, rps
// Stockage en mémoire (prototype). Pour prod -> remplacer par Redis/Mongo.

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' } // pour dev local ; lock down en prod
});

const PORT = process.env.PORT || 3000;

// Servir les fichiers statiques (frontend)
app.use(express.static(__dirname + '/public'));

// In-memory stores (prototype)
const players = new Map(); // playerId -> { id, username, socketId, currentRoom }
const rooms = new Map();   // roomId -> { id, name, gameType, maxPlayers, players: [ids], hostId, status, gameState }
const gameHistory = []; // Stockage temporaire en mémoire

// Helpers
function serializeRooms() {
  // renvoyer une version légère des rooms pour le lobby
  return Array.from(rooms.values()).map(r => ({
    id: r.id, name: r.name, gameType: r.gameType, maxPlayers: r.maxPlayers, players: r.players.length, status: r.status
  }));
}
function getRoomPlayers(room) {
  return room.players.map(id => {
    const p = players.get(id);
    return p ? { id: p.id, username: p.username } : { id, username: 'Unknown' };
  });
}
// Helper pour sauvegarder une partie terminée
function saveToHistory(room) {
  const gs = room.gameState;
  const historyEntry = {
    game: room.gameType,
    winner: gs.winner, // ID du gagnant ou null si égalité
    players: getRoomPlayers(room),
    date: Date.now()
  };
  
  gameHistory.unshift(historyEntry); // Ajoute au début de la liste
  if (gameHistory.length > 50) gameHistory.pop(); // Limite à 50 entrées
}
// Création de salle
function createRoom({ name, gameType, hostId, maxPlayers = 2 }) {
  const id = 'room_' + Math.random().toString(36).slice(2, 9);
  const room = { id, name, gameType, maxPlayers, players: [hostId], hostId, status: 'waiting', gameState: null };
  rooms.set(id, room);
  return room;
}

// Socket.IO
io.on('connection', (socket) => {
  console.log('socket connected:', socket.id);

  // Auth simple: client envoie username, on renvoie playerId
  socket.on('auth:join', ({ username }, cb) => {
    const id = uuidv4();
    players.set(id, { id, username: username || 'Player', socketId: socket.id, currentRoom: null });
    socket.data.playerId = id;
    cb?.({ ok: true, playerId: id });
    // update lobby for everyone
    io.emit('lobby:rooms', serializeRooms());
  });

  // Lister les rooms (on-demand)
  socket.on('lobby:list_rooms', (_, cb) => {
    cb?.({ rooms: serializeRooms() });
  });

  // Créer une room
  socket.on('lobby:create_room', ({ name, gameType, maxPlayers }, cb) => {
    const playerId = socket.data.playerId;
    if (!playerId) return cb?.({ ok: false, message: 'not authenticated' });
    const room = createRoom({ name: name || 'Salon', gameType: gameType || 'tictactoe', hostId: playerId, maxPlayers: maxPlayers || 2 });
    // assign current room and join socket.io room
    const p = players.get(playerId);
    p.currentRoom = room.id;
    socket.join(room.id);
    io.emit('lobby:rooms', serializeRooms());
    cb?.({ ok: true, room: { ...room, players: getRoomPlayers(room) } });
  });

  // Rejoindre une room
  socket.on('room:join', ({ roomId }, cb) => {
    const playerId = socket.data.playerId;
    if (!playerId) return cb?.({ ok: false, message: 'not authenticated' });
    const room = rooms.get(roomId);
    if (!room) return cb?.({ ok: false, message: 'room not found' });
    if (room.players.length >= room.maxPlayers) return cb?.({ ok: false, message: 'room full' });

    room.players.push(playerId);
    players.get(playerId).currentRoom = roomId;
    socket.join(roomId);

    // notify room members
    io.to(roomId).emit('room:state', { room: { ...room, players: getRoomPlayers(room) } });
    io.emit('lobby:rooms', serializeRooms());
    cb?.({ ok: true, room: { ...room, players: getRoomPlayers(room) } });
  });

  // Quitter une room
  socket.on('room:leave', (_, cb) => {
    const playerId = socket.data.playerId;
    if (!playerId) return cb?.({ ok: false });
    const p = players.get(playerId);
    const roomId = p?.currentRoom;
    if (!roomId) return cb?.({ ok: false, message: 'not in a room' });
    const room = rooms.get(roomId);
    if (!room) return cb?.({ ok: false, message: 'room not found' });

    room.players = room.players.filter(x => x !== playerId);
    socket.leave(roomId);
    p.currentRoom = null;

    if (room.players.length === 0) {
      rooms.delete(roomId);
    } else {
      if (room.hostId === playerId) room.hostId = room.players[0]; // promote
      rooms.set(roomId, room);
      io.to(roomId).emit('room:state', { room: { ...room, players: getRoomPlayers(room) } });
    }
    io.emit('lobby:rooms', serializeRooms());
    cb?.({ ok: true });
  });

  // Démarrer la partie (host only) — init gameState par gameType
  socket.on('room:start_game', (_, cb) => {
    const playerId = socket.data.playerId;
    if (!playerId) return cb?.({ ok: false });
    const p = players.get(playerId);
    const roomId = p?.currentRoom;
    if (!roomId) return cb?.({ ok: false, message: 'not in a room' });
    const room = rooms.get(roomId);
    if (!room) return cb?.({ ok: false, message: 'room not found' });
    if (room.hostId !== playerId) return cb?.({ ok: false, message: 'only host can start' });

    // init game state depending on gameType
    if (room.gameType === 'tictactoe') {
      // 3x3 board, X / O assigned to first two players
      const symbols = {};
      if (room.players[0]) symbols[room.players[0]] = 'X';
      if (room.players[1]) symbols[room.players[1]] = 'O';
      room.gameState = { board: Array(9).fill(null), turn: room.players[0], symbols, status: 'playing' };
      room.status = 'playing';
    } else if (room.gameType === 'puissance4') {
      const cols = 7, rows = 6;
      const grid = Array(rows).fill(null).map(() => Array(cols).fill(null));
      const symbols = {};
      if (room.players[0]) symbols[room.players[0]] = 'R';
      if (room.players[1]) symbols[room.players[1]] = 'Y';
      room.gameState = { cols, rows, grid, turn: room.players[0], symbols, status: 'playing' };
      room.status = 'playing';
    } else if (room.gameType === 'rps') {
      room.gameState = { choices: {}, status: 'playing', rounds: [] }; // choices[playerId] = 'rock'|'paper'|'scissors'
      room.status = 'playing';
    } else {
      return cb?.({ ok: false, message: 'unknown game type' });
    }

    rooms.set(roomId, room);
    io.to(roomId).emit('game:state', { gameState: room.gameState });
    io.emit('lobby:rooms', serializeRooms());
    cb?.({ ok: true });
  });

  // Actions in-game (validated server-side)
  socket.on('game:action', ({ type, payload }, cb) => {
    const playerId = socket.data.playerId;
    if (!playerId) return cb?.({ ok: false });
    const player = players.get(playerId);
    const roomId = player?.currentRoom;
    if (!roomId) return cb?.({ ok: false, message: 'not in a room' });
    const room = rooms.get(roomId);
    if (!room || !room.gameState) return cb?.({ ok: false, message: 'game not started' });

    // ---- TicTacToe move ----
    if (room.gameType === 'tictactoe' && type === 'move') {
      const idx = Number(payload.index);
      const gs = room.gameState;
      if (gs.status !== 'playing') return cb?.({ ok: false, message: 'game finished' });
      if (gs.turn !== playerId) return cb?.({ ok: false, message: 'not your turn' });
      if (idx < 0 || idx >= 9 || gs.board[idx] !== null) return cb?.({ ok: false, message: 'invalid move' });

      gs.board[idx] = gs.symbols[playerId];
      // win check
      const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
      const who = gs.symbols[playerId];
      if (wins.some(line => line.every(i => gs.board[i] === who))) {
        gs.status = 'finished'; gs.winner = playerId;
        saveToHistory(room); // <--- AJOUTER CECI
      } else if (gs.board.every(c => c !== null)) {
        gs.status = 'finished'; gs.winner = null; // draw
        saveToHistory(room); // <--- AJOUTER CECI
      } else {
        gs.turn = room.players.find(p => p !== playerId);
      }
      io.to(roomId).emit('game:state', { gameState: gs });
      return cb?.({ ok: true });
    }

    // ---- Puissance4 drop ----
    if (room.gameType === 'puissance4' && type === 'drop') {
      const col = Number(payload.col);
      const gs = room.gameState;
      if (gs.status !== 'playing') return cb?.({ ok: false, message: 'game finished' });
      if (gs.turn !== playerId) return cb?.({ ok: false, message: 'not your turn' });
      if (isNaN(col) || col < 0 || col >= gs.cols) return cb?.({ ok: false, message: 'invalid column' });

      // drop piece into lowest available row
      let placed = false;
      for (let r = gs.rows - 1; r >= 0; r--) {
        if (!gs.grid[r][col]) {
          gs.grid[r][col] = gs.symbols[playerId];
          placed = true;

          // check 4 in a row from (r,col)
          const sym = gs.symbols[playerId];
          function checkDir(dr, dc) {
            let count = 1;
            let rr = r + dr, cc = col + dc;
            while (rr >= 0 && rr < gs.rows && cc >= 0 && cc < gs.cols && gs.grid[rr][cc] === sym) { count++; rr += dr; cc += dc; }
            rr = r - dr; cc = col - dc;
            while (rr >= 0 && rr < gs.rows && cc >= 0 && cc < gs.cols && gs.grid[rr][cc] === sym) { count++; rr -= dr; cc -= dc; }
            return count >= 4;
          }
          if (checkDir(0,1) || checkDir(1,0) || checkDir(1,1) || checkDir(1,-1)) {
            gs.status = 'finished'; gs.winner = playerId;
            saveToHistory(room); // <--- AJOUTER CECI
          } else if (gs.grid.flat().every(c => c !== null)) {
            gs.status = 'finished'; gs.winner = null; // draw
            saveToHistory(room); // <--- AJOUTER CECI
          } else {
            gs.turn = room.players.find(p => p !== playerId);
          }

          io.to(roomId).emit('game:state', { gameState: gs });
          return cb?.({ ok: true });
        }
      }
      if (!placed) return cb?.({ ok: false, message: 'column full' });
    }

    // ---- RPS (Papier-Feuille-Ciseaux) ----
    if (room.gameType === 'rps' && type === 'choice') {
      const choice = payload.choice; // rock|paper|scissors
      const valid = ['rock', 'paper', 'scissors'];
      if (!valid.includes(choice)) return cb?.({ ok: false, message: 'invalid choice' });
      const gs = room.gameState;
      gs.choices[playerId] = choice;

      // if all players have chosen -> evaluate
      if (Object.keys(gs.choices).length === room.players.length) {
        const [p0, p1] = room.players;
        const a = gs.choices[p0], b = gs.choices[p1];
        const outcome = (x,y) => (x === y ? 0 : (x === 'rock' && y === 'scissors') || (x === 'scissors' && y === 'paper') || (x === 'paper' && y === 'rock') ? 1 : -1);
        const res = outcome(a,b);
        gs.last = { [p0]: a, [p1]: b, result: res };
        if (res === 1) gs.winner = p0;
        else if (res === -1) gs.winner = p1;
        else gs.winner = null;
        gs.choices = {}; // reset for next round
        gs.status = 'finished';
        saveToHistory(room);
        
        gs.rounds = gs.rounds || [];
        gs.rounds.push({ winner: gs.winner, choices: gs.last });
        io.to(roomId).emit('game:state', { gameState: gs });
        return cb?.({ ok: true });
      } else {
        // partial state (still waiting)
        io.to(roomId).emit('game:state', { gameState: gs });
        return cb?.({ ok: true });
      }
    }

    return cb?.({ ok: false, message: 'unknown game action' });
  });

  // Chat (optionnel) - generic
  socket.on('chat:message', ({ message }, cb) => {
    const playerId = socket.data.playerId;
    const p = players.get(playerId);
    const roomId = p?.currentRoom;
    if (!playerId || !message) return cb?.({ ok: false });
    if (roomId) {
      io.to(roomId).emit('room:chat', { from: { id: p.id, username: p.username }, message });
    } else {
      io.emit('lobby:chat', { from: { id: p.id, username: p.username }, message });
    }
    cb?.({ ok: true });
  });
  // --- POINT 3 : RÉCUPÉRATION DE L'HISTORIQUE ---
    socket.on('game:get_history', (_, cb) => {
        const playerId = socket.data.playerId;
        if (!playerId) return cb?.({ ok: false });

        // On filtre pour ne donner au joueur que les parties où il était présent
        const userHistory = gameHistory.filter(h => 
            h.players.some(p => p.id === playerId)
        );

        cb?.({ ok: true, history: userHistory });
    });
  // Clean up on disconnect
  socket.on('disconnect', () => {
    const playerId = socket.data.playerId;
    if (!playerId) return;
    const p = players.get(playerId);
    if (!p) return;
    const roomId = p.currentRoom;
    if (roomId) {
      const room = rooms.get(roomId);
      if (room) {
        room.players = room.players.filter(x => x !== playerId);
        if (room.players.length === 0) {
          rooms.delete(roomId);
        } else {
          if (room.hostId === playerId) room.hostId = room.players[0];
          rooms.set(roomId, room);
          io.to(roomId).emit('room:state', { room: { ...room, players: getRoomPlayers(room) } });
        }
      }
    }
    players.delete(playerId);
    io.emit('lobby:rooms', serializeRooms());
    console.log('socket disconnected:', socket.id);

  });
});

// Start server
server.listen(PORT, () => {
  console.log('MiniPlato server listening on port', PORT);
});
