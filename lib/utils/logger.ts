const LOG_LEVEL = (process.env.NEXT_PUBLIC_LOG_LEVEL || 'info') as string;

const levels = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const currentLevel = levels[LOG_LEVEL as keyof typeof levels] || levels.info;

export const logger = {
  debug: (msg: string, data?: any) => {
    if (currentLevel <= levels.debug) {
      console.log(`[DEBUG] ${msg}`, data || '');
    }
  },
  info: (msg: string, data?: any) => {
    if (currentLevel <= levels.info) {
      console.info(`[INFO] ${msg}`, data || '');
    }
  },
  warn: (msg: string, data?: any) => {
    if (currentLevel <= levels.warn) {
      console.warn(`[WARN] ${msg}`, data || '');
    }
  },
  error: (msg: string, error?: any) => {
    if (currentLevel <= levels.error) {
      console.error(`[ERROR] ${msg}`, error || '');
    }
  },
};
