require('dotenv').config();
const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');

// Import services
const DatabaseService = require('./src/services/DatabaseService');
const TaskService = require('./src/services/TaskService');
const ReminderService = require('./src/services/ReminderService');
const ChatService = require('./src/services/ChatService');
const AIService = require('./src/services/AIService');

// Import controllers
const TaskController = require('./src/controllers/TaskController');
const ReminderController = require('./src/controllers/ReminderController');
const ChatController = require('./src/controllers/ChatController');

// Initialize Express app
const app = express();
const server = http.createServer(app);

const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',')
    : ['http://localhost:3000'];

const io = socketIo(server, {
    cors: {
        origin: allowedOrigins,
        methods: ["GET", "POST"]
    }
});

// Security middleware
app.use(helmet());
app.use(cors({ origin: allowedOrigins }));

// Rate limiting
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'So\u2019rovlar soni oshib ketdi. Iltimos, keyinroq qayta urinib ko\u2019ring.' }
});
const chatLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Chat so\u2019rovlari soni oshib ketdi. Iltimos, biroz kuting.' }
});

app.use('/api/', apiLimiter);
app.use('/api/chat', chatLimiter);

// Body parsing
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Simple API key auth middleware (skip for health check and static files)
function apiKeyAuth(req, res, next) {
    const apiKey = process.env.API_KEY;
    if (!apiKey) return next(); // no key configured = auth disabled
    const provided = req.headers['x-api-key'] || req.query.api_key;
    if (provided === apiKey) return next();
    return res.status(401).json({ error: 'Ruxsat berilmadi. API kalit talab qilinadi.' });
}

// Input validation helpers
function validateId(req, res, next) {
    const id = req.params.id;
    if (id && !/^[a-zA-Z0-9_-]+$/.test(id)) {
        return res.status(400).json({ error: 'Noto\u2019g\u2019ri ID formati.' });
    }
    next();
}
function validateSearchQuery(req, res, next) {
    if (req.query.q && req.query.q.length > 200) {
        return res.status(400).json({ error: 'Qidiruv so\u2019rovi juda uzun.' });
    }
    next();
}

// Initialize services
const dbService = new DatabaseService(process.env.DB_PATH || './data/assistant.db');
const taskService = new TaskService(dbService);
const reminderService = new ReminderService(dbService);
const chatService = new ChatService(dbService);
const aiService = new AIService(process.env.OPENAI_API_KEY);

// Initialize controllers
const taskController = new TaskController(taskService);
const reminderController = new ReminderController(reminderService);
const chatController = new ChatController(chatService, aiService, taskService, reminderService);

// Set up reminder handler
reminderService.setReminderHandler(async (reminder) => {
    // Send notification to all connected clients
    io.emit('reminder', {
        id: reminder.id,
        title: reminder.title,
        message: reminder.message,
        dateTime: reminder.dateTime
    });

    // Add system message
    await chatService.addSystemMessage(
        `Eslatma: ${reminder.title} - ${reminder.message}`,
        { reminderId: reminder.id, type: 'reminder_triggered' }
    );

    // Broadcast to chat
    io.emit('message', {
        type: 'system',
        content: `⏰ Eslatma: ${reminder.title} - ${reminder.message}`,
        timestamp: new Date().toISOString()
    });
});

// Apply auth to all /api routes except health
app.use('/api/tasks', apiKeyAuth);
app.use('/api/reminders', apiKeyAuth);
app.use('/api/chat', apiKeyAuth);
app.use('/api/statistics', apiKeyAuth);

// Task routes
app.post('/api/tasks', (req, res) => taskController.createTask(req, res));
app.get('/api/tasks', (req, res) => taskController.getAllTasks(req, res));
app.get('/api/tasks/:id', validateId, (req, res) => taskController.getTask(req, res));
app.put('/api/tasks/:id', validateId, (req, res) => taskController.updateTask(req, res));
app.put('/api/tasks/:id/complete', validateId, (req, res) => taskController.completeTask(req, res));
app.put('/api/tasks/:id/uncomplete', validateId, (req, res) => taskController.uncompleteTask(req, res));
app.delete('/api/tasks/:id', validateId, (req, res) => taskController.deleteTask(req, res));
app.get('/api/tasks/status/:completed', (req, res) => taskController.getTasksByStatus(req, res));
app.get('/api/tasks/priority/:priority', (req, res) => taskController.getTasksByPriority(req, res));
app.get('/api/tasks/overdue', (req, res) => taskController.getOverdueTasks(req, res));
app.get('/api/tasks/due-today', (req, res) => taskController.getTasksDueToday(req, res));
app.get('/api/tasks/due-week', (req, res) => taskController.getTasksDueThisWeek(req, res));
app.get('/api/tasks/search', validateSearchQuery, (req, res) => taskController.searchTasks(req, res));
app.get('/api/tasks/statistics', (req, res) => taskController.getTaskStatistics(req, res));

// Reminder routes
app.post('/api/reminders', (req, res) => reminderController.createReminder(req, res));
app.get('/api/reminders', (req, res) => reminderController.getAllReminders(req, res));
app.get('/api/reminders/active', (req, res) => reminderController.getActiveReminders(req, res));
app.get('/api/reminders/:id', validateId, (req, res) => reminderController.getReminder(req, res));
app.put('/api/reminders/:id', validateId, (req, res) => reminderController.updateReminder(req, res));
app.put('/api/reminders/:id/deactivate', validateId, (req, res) => reminderController.deactivateReminder(req, res));
app.put('/api/reminders/:id/activate', validateId, (req, res) => reminderController.activateReminder(req, res));
app.delete('/api/reminders/:id', validateId, (req, res) => reminderController.deleteReminder(req, res));
app.get('/api/reminders/due', (req, res) => reminderController.getDueReminders(req, res));
app.put('/api/reminders/:id/notified', validateId, (req, res) => reminderController.markReminderNotified(req, res));
app.get('/api/reminders/date/:date', (req, res) => reminderController.getRemindersByDate(req, res));
app.get('/api/reminders/week', (req, res) => reminderController.getRemindersThisWeek(req, res));
app.get('/api/reminders/type/:repeatType', (req, res) => reminderController.getRemindersByType(req, res));
app.get('/api/reminders/search', validateSearchQuery, (req, res) => reminderController.searchReminders(req, res));
app.get('/api/reminders/statistics', (req, res) => reminderController.getReminderStatistics(req, res));

// Chat routes
app.post('/api/chat', (req, res) => chatController.sendMessage(req, res));
app.get('/api/chat/messages', (req, res) => chatController.getMessages(req, res));
app.get('/api/chat/search', validateSearchQuery, (req, res) => chatController.searchMessages(req, res));
app.get('/api/chat/date-range', (req, res) => chatController.getMessagesByDateRange(req, res));
app.delete('/api/chat/clear', (req, res) => chatController.clearOldMessages(req, res));
app.get('/api/chat/statistics', (req, res) => chatController.getChatStatistics(req, res));
app.get('/api/chat/export', (req, res) => chatController.exportChatHistory(req, res));
app.post('/api/chat/voice', (req, res) => chatController.addVoiceMessage(req, res));

// Statistics route
app.get('/api/statistics', async (req, res) => {
    try {
        const [taskStats, reminderStats, chatStats] = await Promise.all([
            taskService.getTaskStatistics(),
            reminderService.getReminderStatistics(),
            chatService.getChatStatistics()
        ]);

        res.json({
            tasks: taskStats,
            reminders: reminderStats,
            chat: chatStats,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Statistikani olish xatosi:', error);
        res.status(500).json({ error: 'Statistikani olishda xatolik yuz berdi' });
    }
});

// Health check route
app.get('/api/health', (req, res) => {
    res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        version: '1.0.0'
    });
});

// Socket.io connection handling
io.on('connection', (socket) => {
    console.log('Foydalanuvchi ulandi:', socket.id);

    // Send welcome message
    socket.emit('message', {
        type: 'system',
        content: 'Assalomu alaykum! O\'zbek yordamchi botiga xush kelibsiz!',
        timestamp: new Date().toISOString()
    });

    // Handle chat messages
    socket.on('message', async (data) => {
        try {
            const response = await chatController.sendMessage({
                body: data
            }, {
                json: (result) => socket.emit('response', result),
                status: (code) => socket.emit('error', { code })
            });
        } catch (error) {
            console.error('Socket xabar xatosi:', error);
            socket.emit('error', { message: 'Xabarni qayta ishlashda xatolik.' });
        }
    });

    // Handle task updates
    socket.on('task:update', async (data) => {
        try {
            await taskController.updateTask({
                params: { id: data.id },
                body: data.updates
            }, {
                json: (result) => socket.emit('task:updated', result),
                status: (code) => socket.emit('error', { code })
            });
        } catch (error) {
            console.error('Socket vazifa yangilash xatosi:', error);
            socket.emit('error', { message: 'Vazifani yangilashda xatolik.' });
        }
    });

    // Handle reminder updates
    socket.on('reminder:update', async (data) => {
        try {
            await reminderController.updateReminder({
                params: { id: data.id },
                body: data.updates
            }, {
                json: (result) => socket.emit('reminder:updated', result),
                status: (code) => socket.emit('error', { code })
            });
        } catch (error) {
            console.error('Socket eslatma yangilash xatosi:', error);
            socket.emit('error', { message: 'Eslatmani yangilashda xatolik.' });
        }
    });

    // Handle disconnection
    socket.on('disconnect', () => {
        console.log('Foydalanuvchi uzildi:', socket.id);
    });
});

// Error handling middleware
app.use((error, req, res, next) => {
    console.error('Server xatosi:', error);
    const response = { error: 'Serverda xatolik yuz berdi' };
    if (process.env.NODE_ENV === 'development') {
        response.message = error.message;
    }
    res.status(500).json(response);
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Sahifa topilmadi' });
});

// Start server
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`🚀 O'zbek yordamchi boti ${PORT} portida ishga tushdi`);
    console.log(`📱 Veb interfeys: http://localhost:${PORT}`);
    console.log(`🔌 Socket.io ulanishi tayyor`);
});

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\n🛑 Server to\'xtatilmoqda...');
    
    // Stop reminder checker
    reminderService.stopReminderChecker();
    
    // Close database connection
    dbService.close();
    
    // Close server
    server.close(() => {
        console.log('✅ Server muvaffaqiyatli to\'xtatildi');
        process.exit(0);
    });
});

process.on('SIGTERM', () => {
    console.log('\n🛑 Server to\'xtatilmoqda...');
    
    // Stop reminder checker
    reminderService.stopReminderChecker();
    
    // Close database connection
    dbService.close();
    
    // Close server
    server.close(() => {
        console.log('✅ Server muvaffaqiyatli to\'xtatildi');
        process.exit(0);
    });
});
