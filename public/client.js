// Le composant createApp de Vue.js lie directement la logique JavaScript au code HTML (réactivité)
const { createApp } = Vue;
const socket = io(); // Connexion bidirectionnelle au serveur Socket.IO

createApp({
  data() {
    // ÉTAT LOCAL DE L'APPLICATION
    // Chaque fois qu'une de ces variables est modifiée, Vue.js met à jour la page Web automatiquement.
    return {
      view: 'login', // L'écran actif actuel (login, mode_selection, lobby, room, profile...)
      lobbyTab: 'multi',
      snakeState: { score: 0, highScore: 0, gameOver: false },
      tetrisState: { score: 0, lines: 0, gameOver: false },
      username: '',
      myId: null,
      rooms: [],
      currentRoom: null,
      gameState: null,
      history: [],
      newRoom: { name: '', gameType: 'tictactoe' },
      messages: [],
      chatInput: '',
      chatOpen: false,
      notifications: [],
      quickMatchGame: 'any'
    }
  },
  methods: {
    notify(text, icon = 'fa-solid fa-bell') {
      const id = Date.now() + Math.random();
      this.notifications.push({ id, text, icon });
      setTimeout(() => {
        this.notifications = this.notifications.filter(n => n.id !== id);
      }, 4000);
    },
    login() {
      if (!this.username.trim()) return;
      socket.emit('auth:join', { username: this.username }, (res) => {
        if (res.ok) {
          this.myId = res.playerId;
          this.view = 'mode_selection';
        }
      });
    },
    selectMode(mode) {
      this.lobbyTab = mode;
      this.view = 'lobby';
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
    quickMatch() {
      socket.emit('lobby:quick_match', { gameType: this.quickMatchGame }, (res) => {
        if (res.ok) {
          this.currentRoom = res.room;
          this.view = 'room';
        }
      });
    },
    startGame() {
      socket.emit('room:start_game', {});
    },
    sendAction(type, payload) {
      socket.emit('game:action', { type, payload });
    },
    sendChat() {
      if (!this.chatInput.trim()) return;
      socket.emit('chat:message', { message: this.chatInput }, (res) => {
        if (res.ok) this.chatInput = '';
      });
    },
    scrollToBottom() {
      this.$nextTick(() => {
        const el = document.getElementById('chat-messages');
        if (el) el.scrollTop = el.scrollHeight;
      });
    },
    fetchHistory() {
      this.view = 'profile';
      socket.emit('game:get_history', {}, (res) => {
        if (res.ok) this.history = res.history;
      });
    },
    startSnake() {
      this.view = 'solo_snake';
      this.snakeState.score = 0;
      this.snakeState.gameOver = false;
      this.$nextTick(() => {
        this.initSnakeGame();
      });
    },
    leaveSnake() {
      if (this.snakeInterval) {
        clearInterval(this.snakeInterval);
        this.snakeInterval = null;
      }
      if (this.snakeKeyHandler) {
        window.removeEventListener('keydown', this.snakeKeyHandler);
        this.snakeKeyHandler = null;
      }
      this.view = 'lobby';
    },
    startTetris() {
      this.view = 'solo_tetris';
      this.tetrisState.score = 0;
      this.tetrisState.lines = 0;
      this.tetrisState.gameOver = false;
      this.$nextTick(() => {
        this.initTetrisGame();
      });
    },
    leaveTetris() {
      if (this.tetrisInterval) {
        clearInterval(this.tetrisInterval);
        this.tetrisInterval = null;
      }
      if (this.tetrisKeyHandler) {
        window.removeEventListener('keydown', this.tetrisKeyHandler);
        this.tetrisKeyHandler = null;
      }
      this.view = 'lobby';
    },
    initSnakeGame() {
      const canvas = document.getElementById('snake-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const gridSize = 20;
      let snake = [{x: 10, y: 10}];
      let apple = {x: 15, y: 15};
      let dx = 0;
      let dy = 0;
      let nextDx = 1; // Je commence à avancer vers la droite
      let nextDy = 0;

      if (this.snakeInterval) clearInterval(this.snakeInterval);
      if (this.snakeKeyHandler) window.removeEventListener('keydown', this.snakeKeyHandler);

      this.snakeKeyHandler = (e) => {
        if (['ArrowUp', 'w', 'W'].includes(e.key) && dy === 0) { nextDx = 0; nextDy = -1; e.preventDefault(); }
        if (['ArrowDown', 's', 'S'].includes(e.key) && dy === 0) { nextDx = 0; nextDy = 1; e.preventDefault(); }
        if (['ArrowLeft', 'a', 'A'].includes(e.key) && dx === 0) { nextDx = -1; nextDy = 0; e.preventDefault(); }
        if (['ArrowRight', 'd', 'D'].includes(e.key) && dx === 0) { nextDx = 1; nextDy = 0; e.preventDefault(); }
      };
      window.addEventListener('keydown', this.snakeKeyHandler, { passive: false });

      const draw = () => {
        if (this.snakeState.gameOver || this.view !== 'solo_snake') return;

        dx = nextDx;
        dy = nextDy;

        const head = { x: snake[0].x + dx, y: snake[0].y + dy };

        // Je vérifie si le serpent touche un mur
        if (head.x < 0 || head.x >= 20 || head.y < 0 || head.y >= 20) {
          this.snakeState.gameOver = true;
        }

        // Je vérifie si le serpent se mord la queue
        for (let i = 0; i < snake.length; i++) {
          if (head.x === snake[i].x && head.y === snake[i].y) {
            this.snakeState.gameOver = true;
          }
        }

        if (this.snakeState.gameOver) {
          if (this.snakeState.score > this.snakeState.highScore) {
            this.snakeState.highScore = this.snakeState.score;
          }
          return;
        }

        snake.unshift(head);

        if (head.x === apple.x && head.y === apple.y) {
          this.snakeState.score += 10;
          let newAppleValid = false;
          while(!newAppleValid) {
            apple = {
              x: Math.floor(Math.random() * 20),
              y: Math.floor(Math.random() * 20)
            };
            newAppleValid = !snake.some(segment => segment.x === apple.x && segment.y === apple.y);
          }
        } else {
          snake.pop();
        }

        // Rendu visuel (Je dessine sur le Canvas)
        ctx.fillStyle = '#0f172a'; // J'applique la couleur de fond
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Je trace la grille (pour le style néon rétro)
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1;
        for(let i = 0; i <= 20; i++) {
          ctx.beginPath(); ctx.moveTo(i * gridSize, 0); ctx.lineTo(i * gridSize, 400); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, i * gridSize); ctx.lineTo(400, i * gridSize); ctx.stroke();
        }

        // Je dessine la pomme
        ctx.fillStyle = '#ef4444'; 
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#ef4444';
        ctx.beginPath();
        ctx.arc(apple.x * gridSize + gridSize/2, apple.y * gridSize + gridSize/2, gridSize/2.5, 0, Math.PI*2);
        ctx.fill();

        // Je dessine le serpent segment par segment
        ctx.shadowBlur = 0;
        snake.forEach((segment, i) => {
          ctx.fillStyle = i === 0 ? '#10b981' : '#34d399';
          if (i === 0) {
            ctx.shadowBlur = 15;
            ctx.shadowColor = '#10b981';
          } else {
            ctx.shadowBlur = 0;
          }
          ctx.beginPath();
          ctx.roundRect(segment.x * gridSize + 2, segment.y * gridSize + 2, gridSize - 4, gridSize - 4, 4);
          ctx.fill();
        });
        ctx.shadowBlur = 0; // Je réinitialise l'ombre pour le reste
      };

      this.snakeInterval = setInterval(draw, 120);
    },
    initTetrisGame() {
      const canvas = document.getElementById('tetris-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const COLS = 10;
      const ROWS = 20;
      const BLOCK_SIZE = 24;

      const SHAPES = {
        'I': [[1, 1, 1, 1]],
        'J': [[1, 0, 0], [1, 1, 1]],
        'L': [[0, 0, 1], [1, 1, 1]],
        'O': [[1, 1], [1, 1]],
        'S': [[0, 1, 1], [1, 1, 0]],
        'T': [[0, 1, 0], [1, 1, 1]],
        'Z': [[1, 1, 0], [0, 1, 1]]
      };
      
      const COLORS = {
        'I': '#00f0f0', 'J': '#0000f0', 'L': '#f0a000',
        'O': '#f0f000', 'S': '#00f000', 'T': '#a000f0', 'Z': '#f00000'
      };

      let grid = Array(ROWS).fill(null).map(() => Array(COLS).fill(0));
      let piece = null;

      const createPiece = () => {
        const types = Object.keys(SHAPES);
        const type = types[Math.floor(Math.random() * types.length)];
        const shape = SHAPES[type];
        return {
          pos: { x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 },
          shape,
          color: COLORS[type]
        };
      };

      const collide = (p, g) => {
        for (let y = 0; y < p.shape.length; y++) {
          for (let x = 0; x < p.shape[y].length; x++) {
            if (p.shape[y][x] !== 0 && (g[y + p.pos.y] && g[y + p.pos.y][x + p.pos.x]) !== 0) {
              return true;
            }
          }
        }
        return false;
      };

      const rotate = (matrix) => {
        return matrix[0].map((_, i) => matrix.map(row => row[i]).reverse());
      };

      const merge = (p, g) => {
        p.shape.forEach((row, y) => {
          row.forEach((value, x) => {
            if (value !== 0) g[y + p.pos.y][x + p.pos.x] = p.color;
          });
        });
      };

      const sweep = (g) => {
        let rowCount = 0;
        for (let y = ROWS - 1; y >= 0; y--) {
          if (g[y].every(value => value !== 0)) {
            const row = g.splice(y, 1)[0].fill(0);
            g.unshift(row);
            y++;
            rowCount++;
          }
        }
        if (rowCount > 0) {
          this.tetrisState.lines += rowCount;
          this.tetrisState.score += [0, 40, 100, 300, 1200][rowCount] || 2000;
        }
      };

      piece = createPiece();

      if (this.tetrisInterval) clearInterval(this.tetrisInterval);
      if (this.tetrisKeyHandler) window.removeEventListener('keydown', this.tetrisKeyHandler);

      this.tetrisKeyHandler = (e) => {
        if (this.tetrisState.gameOver) return;
        if (e.key === 'ArrowLeft') {
          piece.pos.x--;
          if (collide(piece, grid)) piece.pos.x++;
          e.preventDefault();
        } else if (e.key === 'ArrowRight') {
          piece.pos.x++;
          if (collide(piece, grid)) piece.pos.x--;
          e.preventDefault();
        } else if (e.key === 'ArrowDown') {
          piece.pos.y++;
          if (collide(piece, grid)) {
            piece.pos.y--;
            merge(piece, grid);
            sweep(grid);
            piece = createPiece();
            if (collide(piece, grid)) this.tetrisState.gameOver = true;
          }
          e.preventDefault();
        } else if (e.key === 'ArrowUp') {
          const oldShape = piece.shape;
          piece.shape = rotate(piece.shape);
          if (collide(piece, grid)) piece.shape = oldShape;
          e.preventDefault();
        }
      };
      window.addEventListener('keydown', this.tetrisKeyHandler);

      let dropCounter = 0;
      let lastTime = 0;

      const draw = (time = 0) => {
        if (this.tetrisState.gameOver || this.view !== 'solo_tetris') return;

        const deltaTime = time - lastTime;
        lastTime = time;
        dropCounter += deltaTime;

        if (dropCounter > 800) {
          piece.pos.y++;
          if (collide(piece, grid)) {
            piece.pos.y--;
            merge(piece, grid);
            sweep(grid);
            piece = createPiece();
            if (collide(piece, grid)) this.tetrisState.gameOver = true;
          }
          dropCounter = 0;
        }

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Je dessine la grille de Tetris
        grid.forEach((row, y) => {
          row.forEach((value, x) => {
            if (value !== 0) {
              ctx.fillStyle = value;
              ctx.fillRect(x * BLOCK_SIZE, y * BLOCK_SIZE, BLOCK_SIZE - 1, BLOCK_SIZE - 1);
            }
          });
        });

        // Je dessine la pièce courante (Tetromino)
        piece.shape.forEach((row, y) => {
          row.forEach((value, x) => {
            if (value !== 0) {
              ctx.fillStyle = piece.color;
              ctx.fillRect((x + piece.pos.x) * BLOCK_SIZE, (y + piece.pos.y) * BLOCK_SIZE, BLOCK_SIZE - 1, BLOCK_SIZE - 1);
            }
          });
        });

        requestAnimationFrame(draw);
      };

      requestAnimationFrame(draw);
    }
  },
  mounted() {
    socket.on('lobby:rooms', (data) => {
      if (this.view === 'lobby' && this.rooms.length > 0 && data.length > this.rooms.length) {
         this.notify("Un nouveau salon est disponible !", "fa-solid fa-door-open");
      }
      this.rooms = data;
    });
    socket.on('room:state', ({ room }) => {
      if (this.currentRoom && room.players.length > this.currentRoom.players.length) {
         const newPlayer = room.players[room.players.length - 1];
         if (newPlayer.id !== this.myId) {
           this.notify(`${newPlayer.username} a rejoint le salon !`, 'fa-solid fa-user-plus');
         }
      } else if (this.currentRoom && room.players.length < this.currentRoom.players.length) {
         this.notify("Un joueur a quitté le salon.", "fa-solid fa-user-minus");
      }
      this.currentRoom = room;
    });
    socket.on('game:state', ({ gameState }) => {
      this.gameState = gameState;
    });
    socket.on('lobby:chat', (msg) => {
      if (!this.currentRoom) {
        this.messages.push(msg);
        this.scrollToBottom();
        if (!this.chatOpen && msg.from.id !== this.myId) {
          this.notify(`Message Global de ${msg.from.username}`, 'fa-solid fa-comment-dots');
        }
      }
    });
    socket.on('lobby:chat_history', ({ messages }) => {
      if (!this.currentRoom) {
        this.messages = messages;
        this.scrollToBottom();
      }
    });
    socket.on('room:chat', (msg) => {
      this.messages.push(msg);
      this.scrollToBottom();
      if (!this.chatOpen && msg.from.id !== this.myId) {
        this.notify(`Nouveau message de ${msg.from.username}`, 'fa-solid fa-comment-dots');
      }
    });
    socket.on('room:chat_history', ({ messages }) => {
      this.messages = messages;
      this.scrollToBottom();
    });
    // Je vide la boîte de chat lorsque je change de salon
    this.$watch('currentRoom', () => {
      this.messages = [];
    });
  }
}).mount('#app');