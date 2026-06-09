require('dotenv').config();
const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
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
const io = socketIo(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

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
    try {
        // Send notification to all connected clients
        io.emit('reminder', {
            id: reminder.id,
            title: reminder.title,
            message: reminder.message,
            dateTime: reminder.dateTime
        });

        // Add system message
        try {
            await chatService.addSystemMessage(
                `Eslatma: ${reminder.title} - ${reminder.message}`,
                { reminderId: reminder.id, type: 'reminder_triggered' }
            );
        } catch (dbError) {
            console.error('Eslatma tizim xabarini saqlashda xatolik:', dbError);
        }

        // Broadcast to chat regardless of DB save result
        io.emit('message', {
            type: 'system',
            content: `⏰ Eslatma: ${reminder.title} - ${reminder.message}`,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Eslatma ishlov berishda xatolik:', error);
    }
});

// API Routes
app.use('/api/tasks', (req, res, next) => {
    req.taskController = taskController;
    next();
});

app.use('/api/reminders', (req, res, next) => {
    req.reminderController = reminderController;
    next();
});

app.use('/api/chat', (req, res, next) => {
    req.chatController = chatController;
    next();
});

// Task routes
app.post('/api/tasks', (req, res) => taskController.createTask(req, res));
app.get('/api/tasks', (req, res) => taskController.getAllTasks(req, res));
app.get('/api/tasks/:id', (req, res) => taskController.getTask(req, res));
app.put('/api/tasks/:id', (req, res) => taskController.updateTask(req, res));
app.put('/api/tasks/:id/complete', (req, res) => taskController.completeTask(req, res));
app.put('/api/tasks/:id/uncomplete', (req, res) => taskController.uncompleteTask(req, res));
app.delete('/api/tasks/:id', (req, res) => taskController.deleteTask(req, res));
app.get('/api/tasks/status/:completed', (req, res) => taskController.getTasksByStatus(req, res));
app.get('/api/tasks/priority/:priority', (req, res) => taskController.getTasksByPriority(req, res));
app.get('/api/tasks/overdue', (req, res) => taskController.getOverdueTasks(req, res));
app.get('/api/tasks/due-today', (req, res) => taskController.getTasksDueToday(req, res));
app.get('/api/tasks/due-week', (req, res) => taskController.getTasksDueThisWeek(req, res));
app.get('/api/tasks/search', (req, res) => taskController.searchTasks(req, res));
app.get('/api/tasks/statistics', (req, res) => taskController.getTaskStatistics(req, res));

// Reminder routes
app.post('/api/reminders', (req, res) => reminderController.createReminder(req, res));
app.get('/api/reminders', (req, res) => reminderController.getAllReminders(req, res));
app.get('/api/reminders/active', (req, res) => reminderController.getActiveReminders(req, res));
app.get('/api/reminders/:id', (req, res) => reminderController.getReminder(req, res));
app.put('/api/reminders/:id', (req, res) => reminderController.updateReminder(req, res));
app.put('/api/reminders/:id/deactivate', (req, res) => reminderController.deactivateReminder(req, res));
app.put('/api/reminders/:id/activate', (req, res) => reminderController.activateReminder(req, res));
app.delete('/api/reminders/:id', (req, res) => reminderController.deleteReminder(req, res));
app.get('/api/reminders/due', (req, res) => reminderController.getDueReminders(req, res));
app.put('/api/reminders/:id/notified', (req, res) => reminderController.markReminderNotified(req, res));
app.get('/api/reminders/date/:date', (req, res) => reminderController.getRemindersByDate(req, res));
app.get('/api/reminders/week', (req, res) => reminderController.getRemindersThisWeek(req, res));
app.get('/api/reminders/type/:repeatType', (req, res) => reminderController.getRemindersByType(req, res));
app.get('/api/reminders/search', (req, res) => reminderController.searchReminders(req, res));
app.get('/api/reminders/statistics', (req, res) => reminderController.getReminderStatistics(req, res));

// Chat routes
app.post('/api/chat', (req, res) => chatController.sendMessage(req, res));
app.get('/api/chat/messages', (req, res) => chatController.getMessages(req, res));
app.get('/api/chat/search', (req, res) => chatController.searchMessages(req, res));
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
            await chatController.sendMessage({
                body: data
            }, {
                json: (result) => socket.emit('response', result),
                status: function(code) {
                    this._statusCode = code;
                    return {
                        json: (body) => socket.emit('error', { code, ...body })
                    };
                }
            });
        } catch (error) {
            console.error('Socket xabar xatosi:', error);
            socket.emit('error', { message: error.message || 'Ichki server xatosi' });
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
                status: function(code) {
                    this._statusCode = code;
                    return {
                        json: (body) => socket.emit('error', { code, ...body })
                    };
                }
            });
        } catch (error) {
            console.error('Socket vazifa yangilash xatosi:', error);
            socket.emit('error', { message: error.message || 'Vazifani yangilashda xatolik' });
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
                status: function(code) {
                    this._statusCode = code;
                    return {
                        json: (body) => socket.emit('error', { code, ...body })
                    };
                }
            });
        } catch (error) {
            console.error('Socket eslatma yangilash xatosi:', error);
            socket.emit('error', { message: error.message || 'Eslatmani yangilashda xatolik' });
        }
    });

    // Handle disconnection
    socket.on('disconnect', () => {
        console.log('Foydalanuvchi uzildi:', socket.id);
    });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({
        error: 'Sahifa topilmadi',
        message: `${req.method} ${req.path} yo\'nalishi topilmadi`
    });
});

// Error handling middleware (must be last — 4-arg signature)
app.use((error, req, res, next) => {
    console.error('Server xatosi:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
        error: statusCode === 500 ? 'Serverda xatolik yuz berdi' : error.message,
        message: process.env.NODE_ENV === 'production' ? undefined : error.message
    });
});

// Start server
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`🚀 O'zbek yordamchi boti ${PORT} portida ishga tushdi`);
    console.log(`📱 Veb interfeys: http://localhost:${PORT}`);
    console.log(`🔌 Socket.io ulanishi tayyor`);
});

server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
        console.error(`❌ ${PORT} port allaqachon band. Boshqa portni tanlang.`);
    } else {
        console.error('❌ Server xatosi:', error);
    }
    process.exit(1);
});

// Graceful shutdown
function gracefulShutdown(signal) {
    console.log(`\n🛑 Server to'xtatilmoqda (${signal})...`);

    // Force exit if shutdown takes too long
    const forceExitTimeout = setTimeout(() => {
        console.error('⚠️ Graceful shutdown vaqti tugadi, majburiy to\'xtatish...');
        process.exit(1);
    }, 10000);
    forceExitTimeout.unref();

    try {
        reminderService.stopReminderChecker();
    } catch (error) {
        console.error('Eslatmalar tekshiruvchisini to\'xtatishda xatolik:', error);
    }

    try {
        dbService.close();
    } catch (error) {
        console.error('Ma\'lumotlar bazasini yopishda xatolik:', error);
    }

    server.close((error) => {
        if (error) {
            console.error('Serverni yopishda xatolik:', error);
            process.exit(1);
        }
        console.log('✅ Server muvaffaqiyatli to\'xtatildi');
        process.exit(0);
    });
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// Global error handlers
process.on('unhandledRejection', (reason, promise) => {
    console.error('Kutilmagan promise rad etildi:', reason);
});

process.on('uncaughtException', (error) => {
    console.error('Kutilmagan xatolik:', error);
    gracefulShutdown('uncaughtException');
});
