/* Chess Quest — gamification constants: levels, badges, theme rewards, avatars. */

window.AVATARS = ['🦊', '🐯', '🦁', '🐸', '🦉', '🐼', '🦄', '🐙', '🤖', '👑', '🐲', '🐺'];

window.LEVEL_XP = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500, 3200, 4000, 5000, 6200];

window.LEVEL_TITLES = [
  'Eager Pawn', 'Pawn Pusher', 'Knight Hopper', 'Bishop Buddy', 'Rook Rookie',
  'Castle Keeper', 'Tactics Trainee', 'Checkmate Chaser', "Queen's Apprentice",
  'Board Boss', 'Strategy Sage', 'Grandmaster-in-Training', 'Chess Quest Legend',
];

/* Badge triggers are checked in progress.js — `id` is the contract. */
window.BADGES = [
  { id: 'first-steps',    emoji: '👣', name: 'First Steps',     desc: 'Complete your first lesson' },
  { id: 'board-scholar',  emoji: '🏫', name: 'Board Scholar',   desc: 'Beat the Chapter 1 boss' },
  { id: 'piece-parade',   emoji: '🎠', name: 'Piece Parade',    desc: '3-star every Chapter 1 lesson' },
  { id: 'castle-builder', emoji: '🏰', name: 'Castle Builder',  desc: 'Castle in a bot game' },
  { id: 'en-garde',       emoji: '🥖', name: 'En Garde!',       desc: 'Capture en passant in a bot game' },
  { id: 'promotion-party',emoji: '👑', name: 'Promotion Party', desc: 'Promote a pawn in a bot game' },
  { id: 'first-victory',  emoji: '⚔️', name: 'First Victory',   desc: 'Win your first bot game' },
  { id: 'underdog',       emoji: '🛡️', name: 'Underdog',        desc: 'Win a bot game playing Black' },
  { id: 'bot-buster',     emoji: '🤖', name: 'Bot Buster',      desc: 'Beat every bot at least once' },
  { id: 'giant-slayer',   emoji: '💪', name: 'Giant Slayer',    desc: 'Beat Quinn or King Maximus' },
  { id: 'flawless',       emoji: '🧹', name: 'Flawless',        desc: 'Win with no hints, undos, or lost queen' },
  { id: 'puzzle-apprentice', emoji: '🧩', name: 'Puzzle Apprentice', desc: 'Solve 10 puzzles' },
  { id: 'puzzle-wizard',  emoji: '🧙', name: 'Puzzle Wizard',   desc: 'Solve 100 puzzles' },
  { id: 'sharp-eye',      emoji: '👁️', name: 'Sharp Eye',       desc: '10 first-try solves in a row' },
  { id: 'climbing-800',   emoji: '📈', name: 'Climbing',        desc: 'Puzzle rating reaches 800' },
  { id: 'soaring-1200',   emoji: '🚀', name: 'Soaring',         desc: 'Puzzle rating reaches 1200' },
  { id: 'tactician-1500', emoji: '🌟', name: 'Tactician',       desc: 'Puzzle rating reaches 1500' },
  { id: 'fork-master',    emoji: '🍴', name: 'Fork Master',     desc: 'Solve 15 fork puzzles' },
  { id: 'pin-pro',        emoji: '📌', name: 'Pin Pro',         desc: 'Solve 15 pin puzzles' },
  { id: 'mate-detective', emoji: '🕵️', name: 'Mate Detective',  desc: 'Solve 25 checkmate puzzles' },
  { id: 'habit-hero',     emoji: '📅', name: 'Habit Hero',      desc: 'Play 3 days in a row' },
  { id: 'week-warrior',   emoji: '🗓️', name: 'Week Warrior',    desc: 'Play 7 days in a row' },
  { id: 'graduate',       emoji: '🎓', name: 'Graduate',        desc: 'Beat all 7 chapter bosses' },
];

/* Cosmetic unlocks. `kind`: board | piece. `req` is evaluated in progress.js. */
window.THEME_REWARDS = [
  { id: 'classic', kind: 'board', name: 'Classic Green', req: { type: 'free' } },
  { id: 'forest',  kind: 'board', name: 'Forest',        req: { type: 'level', n: 5 },         reqText: 'Reach level 5' },
  { id: 'ocean',   kind: 'board', name: 'Ocean',         req: { type: 'boss', ch: 4 },         reqText: 'Beat the Chapter 4 boss' },
  { id: 'marble',  kind: 'board', name: 'Marble',        req: { type: 'rating', n: 1000 },     reqText: 'Puzzle rating 1000' },
  { id: 'red',     kind: 'board', name: 'Tournament Red',req: { type: 'streak', n: 7 },        reqText: '7-day streak' },
  { id: 'quest',   kind: 'piece', name: 'Quest',         req: { type: 'free' } },
  { id: 'gold',    kind: 'piece', name: 'Royal Gold',    req: { type: 'maxBeaten', n: 6 },     reqText: 'Beat King Maximus' },
  { id: 'candy',   kind: 'piece', name: 'Candy',         req: { type: 'badge', id: 'graduate' }, reqText: 'Earn the Graduate badge' },
];
