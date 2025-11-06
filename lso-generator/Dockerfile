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

# Health check (simple check if process is running)
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
  CMD pgrep -f "node" || exit 1

# Start application
CMD ["npm", "start"]
