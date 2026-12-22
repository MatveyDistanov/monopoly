const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, 'public')));

const rooms = {};
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function genCode() {
  let code = '';
  for (let i = 0; i < 3; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

io.on('connection', (socket) => {
  socket.on('createRoom', (playerName) => {
    let code = genCode();
    let tries = 0;
    while (rooms[code] && tries < 50) { code = genCode(); tries++; }
    if (rooms[code]) return socket.emit('errorMsg', 'Не удалось создать комнату, попробуйте ещё раз');

    rooms[code] = {
      code,
      host: socket.id,
      players: [{ id: socket.id, name: playerName || 'Игрок', color: '#e94560' }],
      started: false,
    };
    socket.join(code);
    socket.emit('roomCreated', { code, players: rooms[code].players });
  });

  socket.on('joinRoom', ({ code, playerName }) => {
    code = (code || '').toUpperCase().trim();
    const room = rooms[code];
    if (!room) return socket.emit('errorMsg', 'Комната не найдена. Проверьте код.');
    if (room.started) return socket.emit('errorMsg', 'Игра уже началась');
    if (room.players.length >= 4) return socket.emit('errorMsg', 'Комната заполнена');
    if (room.players.some(p => p.id === socket.id)) return;

    const colors = ['#e94560', '#4a9eff', '#2ecc71', '#f1c40f'];
    room.players.push({
      id: socket.id,
      name: playerName || 'Игрок',
      color: colors[room.players.length],
    });
    socket.join(code);
    io.to(code).emit('playersUpdate', room.players);
  });

  socket.on('startGame', (code) => {
    const room = rooms[code];
    if (!room || room.host !== socket.id) return;
    if (room.players.length < 2) return;
    room.started = true;
    io.to(code).emit('gameStarted', room.players);
  });

  socket.on('gameAction', ({ code, action }) => {
    const room = rooms[code];
    if (!room) return;
    io.to(code).emit('gameAction', action);
  });

  socket.on('disconnect', () => {
    for (const code in rooms) {
      const room = rooms[code];
      const idx = room.players.findIndex(p => p.id === socket.id);
      if (idx !== -1) {
        room.players.splice(idx, 1);
        if (room.players.length === 0) {
          delete rooms[code];
        } else {
          if (room.host === socket.id) room.host = room.players[0].id;
          io.to(code).emit('playersUpdate', room.players);
          io.to(code).emit('playerLeft', socket.id);
        }
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Сервер запущен: http://localhost:${PORT}`));
