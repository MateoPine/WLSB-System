# ======================================
# LSO Generator - Multi-stage Build
# ======================================

FROM node:18-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY tsconfig.json ./

# Install dependencies
RUN npm install

# Copy source code
COPY src ./src

# Build TypeScript
RUN npm run build

# ======================================
# Production Stage
# ======================================

FROM node:18-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install production dependencies only
RUN npm install --only=production

# Copy built application from builder
COPY --from=builder /app/dist ./dist

# Create directory for generated files
RUN mkdir -p /app/generated

# Expose port (if needed for API)
EXPOSE 3004

# Health check (HTTP server must be responding)
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
  CMD wget -qO- http://localhost:3004/health || exit 1

# Start all services (HTTP Server + Scheduler)
# HTTP Server: API endpoints on port 3004
# Scheduler:
#   - Generate fixtures every Monday at 02:00 AM
#   - Clean up old files every Monday at 01:00 AM
#   - Update odds continuously every 60 seconds
CMD ["npm", "start"]
