const { createApp } = Vue;
const socket = io();

createApp({
  data() {
    return {
      view: 'login', // login, lobby, room, profile
      username: '',
      myId: null,
      rooms: [],
      currentRoom: null,
      gameState: null,
      history: [],
      newRoom: { name: '', gameType: 'tictactoe' }
    }
  },
  methods: {
    login() {
      if (!this.username.trim()) return;
      socket.emit('auth:join', { username: this.username }, (res) => {
        if (res.ok) {
          this.myId = res.playerId;
          this.view = 'lobby';
        }
      });
    },
    createRoom() {
      socket.emit('lobby:create_room', { ...this.newRoom, maxPlayers: 2 }, (res) => {
        if (res.ok) {
          this.currentRoom = res.room;
          this.view = 'room';
        }
      });
    },
    joinRoom(roomId) {
      socket.emit('room:join', { roomId }, (res) => {
        if (res.ok) {
          this.currentRoom = res.room;
          this.view = 'room';
        }
      });
    },
    leaveRoom() {
      socket.emit('room:leave', {}, () => {
        this.currentRoom = null;
        this.gameState = null;
        this.view = 'lobby';
      });
    },
    startGame() {
      socket.emit('room:start_game', {});
    },
    sendAction(type, payload) {
      socket.emit('game:action', { type, payload });
    },
    fetchHistory() {
      this.view = 'profile';
      socket.emit('game:get_history', {}, (res) => {
        if (res.ok) this.history = res.history;
      });
    }
  },
  mounted() {
    socket.on('lobby:rooms', (data) => this.rooms = data);
    socket.on('room:state', ({ room }) => {
      this.currentRoom = room;
    });
    socket.on('game:state', ({ gameState }) => {
      this.gameState = gameState;
    });
  }
}).mount('#app');