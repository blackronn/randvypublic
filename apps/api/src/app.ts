import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { globalErrorHandler } from './utils/errors.js';
import { getUploadsDirectory } from './utils/upload.js';
import { router } from './routes/index.js';
import { globalApiRateLimiter } from './middleware/security-rate-limit.js';

const IYZICO_CALLBACK_ORIGINS = new Set([
  'https://api.iyzipay.com',
  'https://sandbox-api.iyzipay.com',
]);

export function isAllowedIyzicoCallbackOrigin(origin: string | undefined) {
  return !origin || origin === 'null' || IYZICO_CALLBACK_ORIGINS.has(origin);
}

export function isIyzicoCheckoutDocumentRequest(method: string, path: string) {
  return path === '/api/subscription-checkout/iyzico'
    && (method === 'GET' || method === 'HEAD' || method === 'POST');
}

export function createApp(): express.Express {
  const app = express();

  app.set('trust proxy', 1);

  app.use(helmet());

  // CORS allowlist: prod domain + Vercel preview + Expo + lokal dev. Diğer origin'ler reddedilir.
  const ENV_ALLOWED = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const DEFAULT_ALLOWED = [
    'https://randvy.com',
    'https://www.randvy.com',
    'http://localhost:3000', // web dev
    'http://localhost:3001', // admin dev
    'http://localhost:19006', // expo web
  ];
  const ALLOWED = new Set([...DEFAULT_ALLOWED, ...ENV_ALLOWED]);
  // GÜVENLİK: TÜM *.vercel.app'e credentials ile izin verme — vercel.app subdomain'leri
  // herkese açık kayıt edilebilir; saldırgan evil.vercel.app'ten credentialed istek atardı.
  // Yalnızca kendi projemizin preview'larına (randvy-*) izin ver. Farklı isimli preview
  // gerekiyorsa tam URL'yi CORS_ORIGINS env'ine ekle.
  const VERCEL_PREVIEW = /^https:\/\/randvy-[a-z0-9-]+\.vercel\.app$/i;
  const appCors = cors({
      origin: (origin, cb) => {
        // Origin yoksa (curl, mobil native fetch, server-side): izin ver
        if (!origin) return cb(null, true);
        if (ALLOWED.has(origin) || VERCEL_PREVIEW.test(origin)) return cb(null, true);
        return cb(new Error(`CORS: ${origin} izinli değil`));
      },
      credentials: true,
  });
  const iyzicoCallbackCors = cors({
    origin: (origin, cb) => {
      // iyzico Checkout Form bazı tarayıcılarda callback formunu opaque origin'den
      // gönderdiği için Origin başlığı literal "null" olabilir. Bu istisna yalnızca
      // imzalı state + iyzico token doğrulaması yapan callback endpoint'ine aittir.
      if (isAllowedIyzicoCallbackOrigin(origin)) return cb(null, true);
      return cb(new Error(`CORS: ${origin} iyzico callback icin izinli degil`));
    },
    methods: ['POST'],
    credentials: false,
  });
  app.use((req, res, next) => {
    if (req.path === '/api/subscription-return/iyzico') {
      iyzicoCallbackCors(req, res, next);
      return;
    }
    // Bu endpoint bir JSON API istegi degil, dis tarayicida acilan ve kendi
    // icinde form gonderen tek kullanimlik bir HTML dokumanidir. iOS
    // ASWebAuthenticationSession form POST'unda Origin'i literal "null"
    // gonderebilir. Genel CORS'u tamamen gevsetmek yerine yalnizca imzali
    // state ile korunan bu dokuman rotasini CORS denetiminin disinda tutuyoruz.
    // CORS response header'i eklenmedigi icin cross-origin fetch yaniti yine
    // tarayici tarafindan okunamaz.
    if (isIyzicoCheckoutDocumentRequest(req.method, req.path)) {
      next();
      return;
    }
    appCors(req, res, next);
  });
  // Query string'lerde OAuth code/state veya ödeme dönüş tokenları bulunabilir.
  // İstek loguna yalnızca path yaz; hassas query değerlerini Railway loguna taşıma.
  morgan.token('safe-path', (req) => (req.url ?? '/').split('?')[0]);
  app.use(morgan(':method :safe-path :status :response-time ms - :res[content-length]'));

  app.use('/api', globalApiRateLimiter);

  app.use(express.json({
    limit: '100kb',
    verify: (req, _res, buffer) => {
      // Meta'nin X-Hub-Signature-256 imzasi ham HTTP govdesi uzerinden
      // hesaplanir. Yalnizca bu endpoint icin kopyalayarak diger isteklerde
      // gereksiz bellek kullaniminin onune geciyoruz.
      if (req.url?.startsWith('/api/webhooks/whatsapp/meta')) {
        (req as typeof req & { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
      }
    },
  }));
  app.use(express.urlencoded({ extended: true, limit: '50kb', parameterLimit: 100 }));

  // Cross-Origin-Resource-Policy: cross-origin → farklı origin'den (mobil uygulama)
  // görsel yüklenebilsin. Helmet varsayılan olarak same-origin koyuyor.
  app.use('/uploads', (_req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  }, express.static(getUploadsDirectory()));

  app.use(router);

  app.use(globalErrorHandler);

  return app;
}
