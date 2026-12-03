import winston from 'winston';

const nodeEnv = process.env.NODE_ENV || 'development';

export const logger = winston.createLogger({
  level: nodeEnv === 'production' ? 'info' : 'debug',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    nodeEnv === 'production'
      ? winston.format.json()
      : winston.format.combine(
          winston.format.colorize(),
          winston.format.printf(({ timestamp, level, message, ...meta }) => {
            const extra = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
            return `${timestamp} [${level}] ${message}${extra}`;
          })
        )
  ),
  defaultMeta: { service: 'automation-engine' },
  transports: [new winston.transports.Console()],
});

export function withCorrelation(meta: Record<string, unknown>) {
  return logger.child(meta);
}
