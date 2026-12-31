/** Vercel Functions kirish nuqtasi. vercel.json /api/* so'rovlarini shu yerga yo'naltiradi. */
import { createApp } from '../server/app.ts';

const app = createApp();
const handler = (req: Request) => app.fetch(req);
export { handler as GET, handler as POST, handler as DELETE };
