import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { globalErrorHandler } from './utils/errors.js';
import { getUploadsDirectory } from './utils/upload.js';
import { router } from './routes/index.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(cors());
  app.use(morgan('dev'));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.use('/uploads', express.static(getUploadsDirectory()));

  app.use(router);

  app.use(globalErrorHandler);

  return app;
}
