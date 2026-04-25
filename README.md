# Uzbek Assistant Bot

To'liq funksional o'zbek yordamchi boti - ovozli va matnli aloqa, eslatmalar, ma'lumotlarni saqlash va AI integratsiyasi.

## Xususiyatlari

- 🗣️ **Ovozli aloqa** - Ovozli buyruqlarni tushunish va javob berish
- 💬 **Matnli chat** - Real vaqtda matnli muloqot
- 📅 **Eslatmalar tizimi** - Muhim sanalar va vazifalarni eslatish
- 🧠 **AI integratsiyasi** - Aqlli javoblar va yordam
- 💾 **Ma'lumotlarni saqlash** - Barcha ma'lumotlar bazada saqlanadi
- 🌐 **Veb interfeys** - Zamonaviy va foydalanuvchi uchun qulay dizayn

## O'rnatish

1. Kutubxonalarni o'rnatish:
```bash
npm install
```

2. Konfiguratsiya faylini yarating:
```bash
cp .env.example .env
```

3. `.env` fayliga OpenAI API kalitini kiriting:
```
OPENAI_API_KEY=sizning_openai_api_kalitingiz
```

## Ishga tushirish

- Rivojlanish rejimi:
```bash
npm run dev
```

- Ishlab chiqarish rejimi:
```bash
npm start
```

## Foydalanish

1. Brauzerda `http://localhost:3000` manzilini oching
2. Ovozli yoki matnli muloqotni boshlang
3. Eslatmalar qo'shish uchun "Eslatma qo'sh" buyrug'ini bering
4. AI yordamchi savollaringizga javob beradi

## Texnologiyalar

- **Backend**: Node.js, Express.js
- **Database**: SQLite
- **Real-time**: Socket.io
- **AI**: OpenAI GPT
- **Voice**: Web Speech API
- **Frontend**: HTML, CSS, JavaScript
