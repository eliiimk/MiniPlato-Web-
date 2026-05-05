// server.js
// Backend de MiniPlato Web — Construit avec Node.js, Express et Socket.IO
// Ce fichier est le "cerveau" de mon application. C'est ici que j'ai défini toute la logique serveur.
// J'ai choisi cette architecture pour centraliser l'arbitrage des jeux (pour éviter la triche) et gérer les joueurs.
// 1. Je gère les connexions en temps réel via Socket.IO
// 2. J'ai créé un système de salons (Lobby) et un Matchmaking Rapide
// 3. Je stocke les données temporairement en mémoire (RAM) grâce à des "Maps" JavaScript pour la soutenance.

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' } // J'autorise toutes les origines pour le développement local (à sécuriser en production)
});

const PORT = process.env.PORT || 3000;

// Je sers les fichiers statiques du dossier 'public' (mon frontend)
app.use(express.static(__dirname + '/public'));

// Mes bases de données temporaires en mémoire (pour le prototype)
const players = new Map(); // Associe l'ID du joueur à ses infos : { id, username, socketId, currentRoom }
const rooms = new Map();   // Associe l'ID du salon à ses infos : { id, name, gameType, maxPlayers, players: [ids], hostId, status, gameState }
const gameHistory = [];    // Je stocke ici l'historique de toutes les parties
const lobbyMessages = [];  // L'historique du chat global (limité aux 50 derniers messages)
const roomMessages = new Map(); // Les historiques de chat spécifiques à chaque salon

// --- Fonctions Utilitaires (Helpers) ---
function serializeRooms() {
  // Je renvoie une version allégée des salons pour ne pas surcharger le lobby (sans révéler l'état interne des parties)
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
// Je sauvegarde le résultat d'une partie terminée dans mon historique global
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
// Fonction pour initialiser un nouveau salon
function createRoom({ name, gameType, hostId, maxPlayers = 2 }) {
  const id = 'room_' + Math.random().toString(36).slice(2, 9);
  const room = { id, name, gameType, maxPlayers, players: [hostId], hostId, status: 'waiting', gameState: null };
  rooms.set(id, room);
  return room;
}

// ----- ÉVÉNEMENTS SOCKET.IO -----
// C'est ici que j'écoute toutes les actions envoyées par les joueurs depuis leur navigateur
io.on('connection', (socket) => {
  console.log('Un joueur s\'est connecté :', socket.id);

  // Étape 1 : Authentification simple
  // J'ai décidé de faire une connexion sans mot de passe : le joueur entre son pseudo, et je lui génère un ID unique.
  socket.on('auth:join', ({ username }, cb) => {
    const id = uuidv4();
    players.set(id, { id, username: username || 'Player', socketId: socket.id, currentRoom: null });
    socket.data.playerId = id;
    cb?.({ ok: true, playerId: id });
    // J'envoie l'historique du chat global au nouveau venu
    socket.emit('lobby:chat_history', { messages: lobbyMessages });
    // Je mets à jour la liste des salons pour tout le monde
    io.emit('lobby:rooms', serializeRooms());
  });

  // Permet de rafraîchir manuellement la liste des salons
  socket.on('lobby:list_rooms', (_, cb) => {
    cb?.({ rooms: serializeRooms() });
  });

  // Création d'un nouveau salon par un joueur
  socket.on('lobby:create_room', ({ name, gameType, maxPlayers }, cb) => {
    const playerId = socket.data.playerId;
    if (!playerId) return cb?.({ ok: false, message: 'not authenticated' });
    const room = createRoom({ name: name || 'Salon', gameType: gameType || 'tictactoe', hostId: playerId, maxPlayers: maxPlayers || 2 });
    // J'assigne le créateur à son salon et l'inscris au canal Socket.IO correspondant
    const p = players.get(playerId);
    p.currentRoom = room.id;
    socket.join(room.id);
    io.emit('lobby:rooms', serializeRooms());
    cb?.({ ok: true, room: { ...room, players: getRoomPlayers(room) } });
  });

  // Matchmaking rapide
  socket.on('lobby:quick_match', ({ gameType }, cb) => {
    const playerId = socket.data.playerId;
    if (!playerId) return cb?.({ ok: false, message: 'not authenticated' });

    let availableRoom = null;
    for (const [id, room] of rooms.entries()) {
      if (room.status === 'waiting' && room.players.length < room.maxPlayers) {
        if (gameType === 'any' || room.gameType === gameType) {
          availableRoom = room;
          break;
        }
      }
    }

    if (availableRoom) {
      availableRoom.players.push(playerId);
      players.get(playerId).currentRoom = availableRoom.id;
      socket.join(availableRoom.id);
      
      io.to(availableRoom.id).emit('room:state', { room: { ...availableRoom, players: getRoomPlayers(availableRoom) } });
      const history = roomMessages.get(availableRoom.id) || [];
      socket.emit('room:chat_history', { messages: history });
      io.emit('lobby:rooms', serializeRooms());
      cb?.({ ok: true, room: { ...availableRoom, players: getRoomPlayers(availableRoom) } });
    } else {
      let targetGame = gameType;
      if (gameType === 'any') {
        const games = ['tictactoe', 'puissance4', 'rps'];
        targetGame = games[Math.floor(Math.random() * games.length)];
      }
      const room = createRoom({ name: 'Partie Rapide', gameType: targetGame, hostId: playerId, maxPlayers: 2 });
      const p = players.get(playerId);
      p.currentRoom = room.id;
      socket.join(room.id);
      io.emit('lobby:rooms', serializeRooms());
      cb?.({ ok: true, room: { ...room, players: getRoomPlayers(room) } });
    }
  });

  // Logique pour rejoindre un salon existant
  socket.on('room:join', ({ roomId }, cb) => {
    const playerId = socket.data.playerId;
    if (!playerId) return cb?.({ ok: false, message: 'not authenticated' });
    const room = rooms.get(roomId);
    if (!room) return cb?.({ ok: false, message: 'room not found' });
    if (room.players.length >= room.maxPlayers) return cb?.({ ok: false, message: 'room full' });

    room.players.push(playerId);
    players.get(playerId).currentRoom = roomId;
    socket.join(roomId);

    // Je préviens les autres membres du salon qu'un joueur a rejoint
    io.to(roomId).emit('room:state', { room: { ...room, players: getRoomPlayers(room) } });
    // Envoi de l'historique du salon au nouveau joueur
    const history = roomMessages.get(roomId) || [];
    socket.emit('room:chat_history', { messages: history });

    io.emit('lobby:rooms', serializeRooms());
    cb?.({ ok: true, room: { ...room, players: getRoomPlayers(room) } });
  });

  // Quand un joueur décide de quitter un salon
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
      roomMessages.delete(roomId); // Nettoyage du chat
    } else {
      if (room.hostId === playerId) room.hostId = room.players[0]; // Je donne le rôle d'hôte au joueur suivant si le créateur part
      rooms.set(roomId, room);
      io.to(roomId).emit('room:state', { room: { ...room, players: getRoomPlayers(room) } });
    }
    io.emit('lobby:rooms', serializeRooms());
    cb?.({ ok: true });
  });

  // Démarrage de la partie (uniquement par le créateur du salon)
  socket.on('room:start_game', (_, cb) => {
    const playerId = socket.data.playerId;
    if (!playerId) return cb?.({ ok: false });
    const p = players.get(playerId);
    const roomId = p?.currentRoom;
    if (!roomId) return cb?.({ ok: false, message: 'not in a room' });
    const room = rooms.get(roomId);
    if (!room) return cb?.({ ok: false, message: 'room not found' });
    if (room.hostId !== playerId) return cb?.({ ok: false, message: 'only host can start' });

    // J'initialise l'état du jeu selon le type choisi
    if (room.gameType === 'tictactoe') {
      // Pour le Morpion : plateau 3x3, j'assigne X au joueur 1 et O au joueur 2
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
      room.gameState = { choices: {}, status: 'playing', rounds: [] }; // choices[playerId] = 'pierre'|'feuille'|'ciseaux'
      room.status = 'playing';
    } else {
      return cb?.({ ok: false, message: 'unknown game type' });
    }

    rooms.set(roomId, room);
    io.to(roomId).emit('game:state', { gameState: room.gameState });
    io.emit('lobby:rooms', serializeRooms());
    cb?.({ ok: true });
  });

  // Réception et validation des actions des joueurs en pleine partie
  socket.on('game:action', ({ type, payload }, cb) => {
    const playerId = socket.data.playerId;
    if (!playerId) return cb?.({ ok: false });
    const player = players.get(playerId);
    const roomId = player?.currentRoom;
    if (!roomId) return cb?.({ ok: false, message: 'not in a room' });
    const room = rooms.get(roomId);
    if (!room || !room.gameState) return cb?.({ ok: false, message: 'game not started' });

    // ---- Logique du Morpion (TicTacToe) ----
    if (room.gameType === 'tictactoe' && type === 'move') {
      const idx = Number(payload.index); // Index de la case cliquée par le joueur (0 à 8)
      const gs = room.gameState;
      
      // Sécurité : Je vérifie toujours côté serveur que la partie est bien en cours et que c'est le bon tour
      if (gs.status !== 'playing') return cb?.({ ok: false, message: 'game finished' });
      if (gs.turn !== playerId) return cb?.({ ok: false, message: 'not your turn' });
      if (idx < 0 || idx >= 9 || gs.board[idx] !== null) return cb?.({ ok: false, message: 'invalid move' });

      // J'inscris le symbole du joueur (X ou O) sur la case cliquée
      gs.board[idx] = gs.symbols[playerId];
      
      // Arbitrage : J'ai défini un tableau avec les 8 combinaisons gagnantes (lignes, colonnes, diagonales)
      const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
      const who = gs.symbols[playerId];
      
      // Je parcours mes combinaisons gagnantes. Si l'une d'elles est remplie par le joueur -> VICTOIRE
      if (wins.some(line => line.every(i => gs.board[i] === who))) {
        gs.status = 'finished'; gs.winner = playerId;
        saveToHistory(room); // J'enregistre le résultat pour la page Profil
      } 
      // Sinon, si le plateau est plein (every case !== null), je déclare un Match Nul (Égalité)
      else if (gs.board.every(c => c !== null)) {
        gs.status = 'finished'; gs.winner = null;
        saveToHistory(room); 
      } 
      // Si la partie n'est pas finie, je passe simplement le tour à l'adversaire
      else {
        gs.turn = room.players.find(p => p !== playerId);
      }
      
      // J'envoie instantanément la mise à jour aux deux joueurs
      io.to(roomId).emit('game:state', { gameState: gs });
      return cb?.({ ok: true });
    }

    // ---- Logique du Puissance 4 ----
    if (room.gameType === 'puissance4' && type === 'drop') {
      const col = Number(payload.col);
      const gs = room.gameState;
      if (gs.status !== 'playing') return cb?.({ ok: false, message: 'game finished' });
      if (gs.turn !== playerId) return cb?.({ ok: false, message: 'not your turn' });
      if (isNaN(col) || col < 0 || col >= gs.cols) return cb?.({ ok: false, message: 'invalid column' });

      // J'ai codé la "gravité" : je parcours la colonne de bas en haut et je m'arrête à la première case vide
      let placed = false;
      for (let r = gs.rows - 1; r >= 0; r--) {
        if (!gs.grid[r][col]) {
          gs.grid[r][col] = gs.symbols[playerId];
          placed = true;

          // J'ai créé cette fonction mathématique pour compter s'il y a 4 jetons alignés
          const sym = gs.symbols[playerId];
          function checkDir(dr, dc) {
            let count = 1; // Le jeton qu'on vient de placer compte pour 1
            let rr = r + dr, cc = col + dc;
            // Je regarde dans une direction (ex: en haut à droite)
            while (rr >= 0 && rr < gs.rows && cc >= 0 && cc < gs.cols && gs.grid[rr][cc] === sym) { count++; rr += dr; cc += dc; }
            rr = r - dr; cc = col - dc;
            // Je regarde dans la direction opposée (ex: en bas à gauche)
            while (rr >= 0 && rr < gs.rows && cc >= 0 && cc < gs.cols && gs.grid[rr][cc] === sym) { count++; rr -= dr; cc -= dc; }
            return count >= 4; // Si j'ai compté au moins 4 jetons, c'est gagné !
          }
          
          // J'applique ma fonction de vérification à l'horizontale, verticale et aux deux diagonales
          if (checkDir(0,1) || checkDir(1,0) || checkDir(1,1) || checkDir(1,-1)) {
            gs.status = 'finished'; gs.winner = playerId;
            saveToHistory(room); 
          } else if (gs.grid.flat().every(c => c !== null)) {
            gs.status = 'finished'; gs.winner = null; // Match Nul si la grille est pleine
            saveToHistory(room); 
          } else {
            // C'est au tour de l'autre joueur
            gs.turn = room.players.find(p => p !== playerId);
          }

          io.to(roomId).emit('game:state', { gameState: gs });
          return cb?.({ ok: true });
        }
      }
      if (!placed) return cb?.({ ok: false, message: 'column full' });
    }

    // ---- Logique du Pierre-Feuille-Ciseaux (RPS) ----
    if (room.gameType === 'rps' && type === 'choice') {
      const choice = payload.choice; // rock|paper|scissors
      const valid = ['rock', 'paper', 'scissors'];
      if (!valid.includes(choice)) return cb?.({ ok: false, message: 'invalid choice' });
      
      const gs = room.gameState;
      gs.choices[playerId] = choice; // Le serveur garde le choix du joueur secret en mémoire

      // Si tous les joueurs ont joué, on dévoile les résultats et on calcule le gagnant
      if (Object.keys(gs.choices).length === room.players.length) {
        const [p0, p1] = room.players;
        const a = gs.choices[p0], b = gs.choices[p1];
        
        // Formule mathématique simplifiée pour définir le vainqueur (1 si P0 gagne, -1 si P1 gagne, 0 si égalité)
        const outcome = (x,y) => (x === y ? 0 : (x === 'rock' && y === 'scissors') || (x === 'scissors' && y === 'paper') || (x === 'paper' && y === 'rock') ? 1 : -1);
        const res = outcome(a,b);
        
        // On rend les choix publics dans "gs.last" pour que le frontend puisse afficher les résultats
        gs.last = { [p0]: a, [p1]: b, result: res }; 
        if (res === 1) gs.winner = p0;
        else if (res === -1) gs.winner = p1;
        else gs.winner = null;
        
        gs.choices = {}; // Réinitialise les choix pour pouvoir jouer la manche suivante
        gs.status = 'finished';
        saveToHistory(room);
        
        gs.rounds = gs.rounds || [];
        gs.rounds.push({ winner: gs.winner, choices: gs.last });
        
        io.to(roomId).emit('game:state', { gameState: gs });
        return cb?.({ ok: true });
      } else {
        // Seulement un joueur a joué : on renvoie l'état pour que le front affiche "En attente de l'adversaire..."
        io.to(roomId).emit('game:state', { gameState: gs });
        return cb?.({ ok: true });
      }
    }

    return cb?.({ ok: false, message: 'unknown game action' });
  });

  // Gestion du Chat Privé et Global
  socket.on('chat:message', ({ message }, cb) => {
    const playerId = socket.data.playerId;
    const p = players.get(playerId);
    if (!p || !message) return cb?.({ ok: false });
    
    const roomId = p.currentRoom;
    const msgData = { 
      from: { id: p.id, username: p.username }, 
      message, 
      time: Date.now() 
    };

    if (roomId) {
      const history = roomMessages.get(roomId) || [];
      history.push(msgData);
      if (history.length > 50) history.shift();
      roomMessages.set(roomId, history);
      io.to(roomId).emit('room:chat', msgData);
    } else {
      lobbyMessages.push(msgData);
      if (lobbyMessages.length > 50) lobbyMessages.shift();
      io.emit('lobby:chat', msgData);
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
  // Nettoyage automatique lorsqu'un joueur ferme la page ou perd sa connexion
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

// Lancement du serveur sur le port défini
server.listen(PORT, () => {
  console.log('MiniPlato server listening on port', PORT);
});
