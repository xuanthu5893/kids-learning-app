#!/usr/bin/env node
// Builds the three English packs (subject "anh"):
//   tieng-anh-tu   level 1 – new words around the child: listen and say, then listen and pick
//   tieng-anh-cau  level 2 – short sentences: greetings, about me, likes, feelings
//   tieng-anh-noi  level 3 – scripted talks with a friendly bot (answer by voice or by tapping)
// Pictures are emoji. Run scripts/generate-lesson-audio.js afterwards to record the audio.
//
// Usage: node scripts/build-english-packs.js
'use strict';

const { seeded, writePack } = require('./pack-builder-utils.js');

const g = seeded(20261219);

// ── Level 1: words ──────────────────────────────────────
const TOPICS = [
  { id: 'animals', title: 'Con vật', icon: '🐱', words: [
    ['cat', 'con mèo', '🐱'], ['dog', 'con chó', '🐶'], ['bird', 'con chim', '🐦'], ['fish', 'con cá', '🐟'],
    ['duck', 'con vịt', '🦆'], ['chicken', 'con gà', '🐔'], ['pig', 'con lợn', '🐷'], ['cow', 'con bò', '🐮'],
    ['rabbit', 'con thỏ', '🐰'], ['monkey', 'con khỉ', '🐵'], ['elephant', 'con voi', '🐘'], ['tiger', 'con hổ', '🐯'],
  ] },
  { id: 'things', title: 'Đồ vật', icon: '🎒', words: [
    ['ball', 'quả bóng', '⚽'], ['book', 'quyển sách', '📖'], ['pencil', 'bút chì', '✏️'], ['bag', 'cái cặp', '🎒'],
    ['chair', 'cái ghế', '🪑'], ['bed', 'cái giường', '🛏️'], ['cup', 'cái cốc', '🥤'], ['clock', 'đồng hồ', '⏰'],
    ['hat', 'cái mũ', '🎩'], ['shoe', 'chiếc giày', '👟'], ['umbrella', 'cái ô', '☂️'], ['teddy bear', 'gấu bông', '🧸'],
  ] },
  { id: 'vehicles', title: 'Phương tiện', icon: '🚗', words: [
    ['car', 'ô tô', '🚗'], ['bus', 'xe buýt', '🚌'], ['bike', 'xe đạp', '🚲'], ['motorbike', 'xe máy', '🏍️'],
    ['train', 'tàu hoả', '🚆'], ['plane', 'máy bay', '✈️'], ['boat', 'con thuyền', '⛵'], ['truck', 'xe tải', '🚚'],
    ['taxi', 'xe taxi', '🚕'], ['helicopter', 'trực thăng', '🚁'], ['rocket', 'tên lửa', '🚀'], ['ship', 'tàu thuỷ', '🚢'],
  ] },
  { id: 'food', title: 'Đồ ăn', icon: '🍎', words: [
    ['apple', 'quả táo', '🍎'], ['banana', 'quả chuối', '🍌'], ['orange', 'quả cam', '🍊'], ['grapes', 'quả nho', '🍇'],
    ['watermelon', 'dưa hấu', '🍉'], ['milk', 'sữa', '🥛'], ['bread', 'bánh mì', '🍞'], ['egg', 'quả trứng', '🥚'],
    ['rice', 'cơm', '🍚'], ['cake', 'bánh ngọt', '🍰'], ['ice cream', 'kem', '🍦'], ['candy', 'kẹo', '🍬'],
  ] },
  { id: 'colors', title: 'Màu sắc', icon: '🎨', words: [
    ['red', 'màu đỏ', '🔴'], ['blue', 'màu xanh dương', '🔵'], ['green', 'màu xanh lá', '🟢'], ['yellow', 'màu vàng', '🟡'],
    ['orange', 'màu cam', '🟠'], ['purple', 'màu tím', '🟣'], ['black', 'màu đen', '⚫'], ['white', 'màu trắng', '⚪'],
    ['brown', 'màu nâu', '🟤'],
  ] },
  { id: 'body', title: 'Cơ thể', icon: '👂', words: [
    ['eye', 'con mắt', '👁️'], ['ear', 'cái tai', '👂'], ['nose', 'cái mũi', '👃'], ['mouth', 'cái miệng', '👄'],
    ['hand', 'bàn tay', '✋'], ['foot', 'bàn chân', '🦶'], ['tooth', 'cái răng', '🦷'], ['leg', 'cái chân', '🦵'],
  ] },
];

const toItems = list => list.map(([en, vi, emoji]) => ({ en, vi, emoji }));
const sayPages = items => items.map(it => ({ type: 'say', ...it }));
// Each item once as the answer, with up to 3 other pictures from the same set.
const hearPages = items => g.shuffle(items).map(it => ({
  type: 'hear', en: it.en,
  choices: g.shuffle([it, ...g.pickN(items.filter(o => o !== it), Math.min(3, items.length - 1))]).map(c => ({ en: c.en, emoji: c.emoji })),
}));

const wordLessons = TOPICS.flatMap(t => {
  const items = toItems(t.words);
  return [
    { id: t.id + '-say', title: `${t.title}: nghe và nói`, icon: t.icon, exercises: sayPages(items) },
    { id: t.id + '-hear', title: `${t.title}: nghe chọn hình`, icon: '👂', exercises: hearPages(items) },
  ];
});

// ── Level 2: sentences ──────────────────────────────────
const SENTENCES = [
  { id: 'hello', title: 'Chào hỏi', icon: '👋', list: [
    ['Hello!', 'Xin chào!', '👋'], ['Good morning!', 'Chào buổi sáng!', '🌞'], ['Good night!', 'Chúc ngủ ngon!', '🌙'],
    ['Goodbye!', 'Tạm biệt!', '🚪'], ['Thank you!', 'Cảm ơn!', '🙏'], ['Sorry!', 'Xin lỗi!', '🥺'],
    ['How are you?', 'Bạn có khoẻ không?', '🙂'], ['I am fine, thank you.', 'Tớ khoẻ, cảm ơn bạn.', '😊'],
  ] },
  { id: 'me', title: 'Giới thiệu bản thân', icon: '🙋', list: [
    ["What's your name?", 'Bạn tên là gì?', '❓'], ['My name is Bin.', 'Tớ tên là Bin.', '🙋'],
    ['How old are you?', 'Bạn mấy tuổi?', '🎂'], ['I am five years old.', 'Tớ năm tuổi.', '🖐️'],
    ['I am a boy.', 'Tớ là con trai.', '👦'], ['I am a girl.', 'Tớ là con gái.', '👧'],
    ['This is my mom.', 'Đây là mẹ tớ.', '👩'], ['This is my dad.', 'Đây là bố tớ.', '👨'],
    ['I live in Vietnam.', 'Tớ sống ở Việt Nam.', '🇻🇳'],
  ] },
  { id: 'like', title: 'Sở thích', icon: '❤️', list: [
    ['I like cats.', 'Tớ thích mèo.', '🐱'], ['I like apples.', 'Tớ thích táo.', '🍎'], ['I like red.', 'Tớ thích màu đỏ.', '🔴'],
    ['I like to sing.', 'Tớ thích hát.', '🎤'], ['I like to dance.', 'Tớ thích nhảy.', '💃'], ['I like to draw.', 'Tớ thích vẽ.', '🎨'],
    ['I like to play ball.', 'Tớ thích chơi bóng.', '⚽'], ['I like ice cream.', 'Tớ thích ăn kem.', '🍦'],
  ] },
  { id: 'feel', title: 'Cảm xúc', icon: '😊', list: [
    ['I am happy.', 'Tớ vui.', '😊'], ['I am sad.', 'Tớ buồn.', '😢'], ['I am hungry.', 'Tớ đói.', '😋'],
    ['I am sleepy.', 'Tớ buồn ngủ.', '😴'], ['I am hot.', 'Tớ thấy nóng.', '🥵'], ['I am cold.', 'Tớ thấy lạnh.', '🥶'],
  ] },
];

const sentenceLessons = SENTENCES.flatMap(t => {
  const items = toItems(t.list);
  return [
    { id: t.id + '-say', title: `${t.title}: nghe và nói`, icon: t.icon, exercises: sayPages(items) },
    { id: t.id + '-hear', title: `${t.title}: nghe chọn hình`, icon: '👂', exercises: hearPages(items) },
  ];
});

// ── Level 3: talks with a bot ───────────────────────────
const YES = ['yes', 'yeah', 'yep', 'sure', 'i do', 'of course', 'ok', 'okay'];
// "I do not" must count as no: "do not" adds a second no-word against yes's "i do".
const NO = ['no', 'nope', 'not', 'dont', 'do not', 'i dont'];
const r = (say, emoji, match, reply) => ({ say, emoji, match, reply });

const TALKS = [
  { id: 'meet', title: 'Làm quen', icon: '👋', bot: '🐻', name: 'Teddy', end: 'Bye bye! See you soon!', steps: [
    { bot: "Hi! I'm Teddy. What's your name?", vi: 'Chào con! Tớ là Teddy. Con tên là gì?', other: 'Nice to meet you!',
      replies: [r('My name is Bin.', '🙋', ['my name', 'name is', 'im', 'i am'], 'Nice to meet you!')] },
    { bot: 'How old are you?', vi: 'Con mấy tuổi?', other: 'Wow! You are big!', replies: [
      r('I am four years old.', '4️⃣', ['four', '4'], 'Four! You are big!'),
      r('I am five years old.', '5️⃣', ['five', '5'], 'Five! Great!'),
      r('I am six years old.', '6️⃣', ['six', '6'], 'Six! Super!')] },
    { bot: 'How are you today?', vi: 'Hôm nay con thấy thế nào?', other: 'I see!', replies: [
      r("I'm happy!", '😊', ['happy', 'good', 'fine', 'great', 'ok', 'okay'], "Yay! I'm happy too!"),
      r("I'm sleepy.", '😴', ['sleepy', 'tired'], "Let's take a little rest."),
      r("I'm sad.", '😢', ['sad'], 'Oh no! Here is a big hug!')] },
  ] },
  { id: 'animals', title: 'Con vật con thích', icon: '🐶', bot: '🐰', name: 'Bunny', end: 'Goodbye! Hop, hop, hop!', steps: [
    { bot: 'Hello! Do you like animals?', vi: 'Xin chào! Con có thích con vật không?', other: 'Animals are fun!', replies: [
      r('Yes, I do!', '👍', YES, 'Me too!'),
      r('No, I don’t.', '🙅', NO, "That's okay!")] },
    { bot: 'What animal do you like?', vi: 'Con thích con vật nào?', other: 'Wow, cool!', replies: [
      r('I like cats.', '🐱', ['cat', 'cats', 'kitty'], 'Cats are so cute!'),
      r('I like dogs.', '🐶', ['dog', 'dogs', 'puppy'], 'Dogs are good friends!'),
      r('I like fish.', '🐟', ['fish'], 'Fish can swim!'),
      r('I like rabbits.', '🐰', ['rabbit', 'rabbits', 'bunny'], 'Yay! I am a rabbit!')] },
    { bot: 'What does a cat say?', vi: 'Con mèo kêu thế nào?', other: 'Good try! A cat says meow!', replies: [
      r('Meow!', '🐱', ['meow', 'miao', 'mew'], 'Yes! Meow, meow!')] },
    { bot: 'What does a dog say?', vi: 'Con chó kêu thế nào?', other: 'Good try! A dog says woof!', replies: [
      r('Woof woof!', '🐶', ['woof', 'wolf', 'bark', 'gau'], 'Yes! Woof, woof!')] },
  ] },
  { id: 'food', title: 'Màu và đồ ăn', icon: '🍦', bot: '🐼', name: 'Panda', end: 'Bye bye! Have a yummy day!', steps: [
    { bot: "Hi! I'm Panda. What is your favorite color?", vi: 'Chào con! Tớ là Panda. Con thích màu gì nhất?', other: 'What a nice color!', replies: [
      r('Red!', '🔴', ['red'], 'Red like an apple!'),
      r('Blue!', '🔵', ['blue'], 'Blue like the sky!'),
      r('Pink!', '🩷', ['pink'], 'Pink is so pretty!'),
      r('Green!', '🟢', ['green'], 'Green like a tree!')] },
    { bot: 'Do you like apples?', vi: 'Con có thích táo không?', other: 'Okay!', replies: [
      r('Yes, I do!', '🍎', YES, 'Apples are yummy!'),
      r('No, I don’t.', '🙅', NO, "That's okay!")] },
    { bot: 'What do you like to eat?', vi: 'Con thích ăn gì?', other: 'Yummy!', replies: [
      r('Ice cream!', '🍦', ['ice cream', 'icecream'], 'Ice cream is cold and sweet!'),
      r('Bananas!', '🍌', ['banana', 'bananas'], 'I love bananas too!'),
      r('Cake!', '🍰', ['cake'], 'Yummy cake!'),
      r('Rice!', '🍚', ['rice'], 'Rice makes you strong!')] },
  ] },
  { id: 'day', title: 'Một ngày của bé', icon: '🏠', bot: '🐵', name: 'Momo', end: 'Bye bye! You did great!', steps: [
    { bot: "Hi! I'm Momo. Who do you love?", vi: 'Chào con! Tớ là Momo. Con yêu ai?', other: 'How lovely!', replies: [
      r('I love my mom.', '👩', ['mom', 'mommy', 'mother', 'mum'], 'Your mom loves you too!'),
      r('I love my dad.', '👨', ['dad', 'daddy', 'father'], 'Your dad loves you too!'),
      r('I love my grandma.', '👵', ['grandma', 'granny'], 'Grandma is so sweet!')] },
    { bot: 'What do you like to do?', vi: 'Con thích làm gì?', other: 'That sounds fun!', replies: [
      r('I like to draw.', '🎨', ['draw', 'drawing', 'paint'], 'Drawing is fun!'),
      r('I like to sing.', '🎤', ['sing', 'singing', 'song'], 'La la la! Nice!'),
      r('I like to play ball.', '⚽', ['ball', 'play', 'football', 'soccer'], 'Kick the ball! Goal!')] },
    { bot: 'How do you go to school?', vi: 'Con đi học bằng gì?', other: 'Have a good trip!', replies: [
      r('By motorbike.', '🏍️', ['motorbike', 'motor', 'bike'], 'Vroom, vroom!'),
      r('By car.', '🚗', ['car'], 'Beep beep!'),
      r('On foot.', '🚶', ['foot', 'walk', 'walking'], 'Walking is good for you!')] },
  ] },
];

const talkLessons = TALKS.map(t => ({
  id: 'talk-' + t.id, title: t.title, icon: t.icon,
  exercises: [{ type: 'chat', bot: t.bot, name: t.name, end: t.end, steps: t.steps }],
}));

writePack({ id: 'tieng-anh-tu', title: 'Từ mới quanh bé', subject: 'anh', lessons: wordLessons });
writePack({ id: 'tieng-anh-cau', title: 'Câu đơn giản', subject: 'anh', lessons: sentenceLessons });
writePack({ id: 'tieng-anh-noi', title: 'Trò chuyện cùng bạn thú', subject: 'anh', lessons: talkLessons });
