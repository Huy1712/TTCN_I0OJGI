import 'dotenv/config';
import { closeQR, startQR, momoMode } from './momoModes';
import app from './app';
import { connectDB } from './config/db';

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();
  const server = app.listen({
    port: Number(PORT),
    ...(momoMode() === 'demo' ? { host: '127.0.0.1' } : {}),
  });

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.once('listening', () => {
        server.off('error', reject);
        resolve();
      });
    });
    await startQR();
    console.log(`🚀 Server Nail Atelier đang chạy tại: http://localhost:${PORT}`);
  } catch (error) {
    closeQR();
    if (server.listening) server.close();
    throw error;
  }
};

void startServer().catch((error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Cổng ${PORT} đang được sử dụng. Dừng Backend cũ bằng Ctrl+C trước khi khởi động lại.`);
  } else {
    console.error('Không khởi động được Backend Nail Atelier:', error);
  }
  process.exit(1);
});
