// Fixed version of TaskFlow api/tasks.js
// Changes from the live file (checked 2026-12-15):
// 1. Removed the hardcoded MongoDB connection string — MONGO_URI now comes
//    only from Vercel Environment Variables.
// 2. Moved `await connectDB()` inside the try block, so a database failure
//    returns a JSON 500 error instead of crashing the function
//    (Vercel "FUNCTION_INVOCATION_FAILED").
// 3. If a connection fails, the cached promise is cleared so the next
//    request tries again instead of reusing the failed connection.
// 4. CORS headers are set before connecting, so error responses are valid too.
//
// How to use it (do not paste any secret in chat):
// 1. In MongoDB Atlas, rotate the database password.
// 2. In Vercel > TaskFlow > Settings > Environment Variables, set MONGO_URI
//    to the new connection string (only there, nowhere in the code).
// 3. Replace api/tasks.js in your repo with this file, commit and redeploy.
// 4. Open https://task-manager-dashboard-seven.vercel.app/api/tasks
//    - a JSON list (even an empty []) means it is fixed
//    - a JSON 500 with a message means the database error is now visible

require('dotenv').config({ path: './.env' });

const mongoose = require('mongoose');

const MONGO_URI = process.env.MONGO_URI;

let cached = global.mongoose;
if (!cached) {
  cached = global.mongoose = { conn: null, promise: null };
}

async function connectDB() {
  if (cached.conn) return cached.conn;
  if (!cached.promise) {
    cached.promise = mongoose.connect(MONGO_URI).then((m) => m);
  }
  try {
    cached.conn = await cached.promise;
  } catch (err) {
    cached.promise = null;
    throw err;
  }
  return cached.conn;
}

const taskSchema = new mongoose.Schema(
  {
    title: String,
    description: String,
    priority: String,
    dueDate: String,
    completed: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const Task = mongoose.models.Task || mongoose.model('Task', taskSchema);

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  // Parse ID from URL: /api/tasks/123 → id=123
  const url = req.url || '';
  const id = url.split('/').filter(Boolean).pop();

  try {
    if (!MONGO_URI) {
      return res.status(500).json({ message: 'MONGO_URI is not set in Vercel' });
    }

    await connectDB();

    if (req.method === 'GET') {
      const tasks = await Task.find().sort({ createdAt: -1 });
      return res.json(tasks);
    }

    if (req.method === 'POST') {
      const task = new Task(req.body);
      const saved = await task.save();
      return res.status(201).json(saved);
    }

    if (req.method === 'PUT') {
      if (!id || id === 'tasks') return res.status(400).json({ message: 'Task ID required' });
      const task = await Task.findById(id);
      if (!task) return res.status(404).json({ message: 'Task not found' });
      task.completed = !task.completed;
      const updated = await task.save();
      return res.json(updated);
    }

    if (req.method === 'DELETE') {
      if (!id || id === 'tasks') return res.status(400).json({ message: 'Task ID required' });
      await Task.findByIdAndDelete(id);
      return res.json({ message: 'Task deleted!' });
    }

    res.status(405).json({ message: 'Method not allowed' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
