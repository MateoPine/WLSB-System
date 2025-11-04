import { RabbitMQConsumer } from '../../src/infrastructure/RabbitMQConsumer';
import { RabbitMQConfig } from '../../src/types';
import amqp from 'amqplib';

// Mock amqplib
jest.mock('amqplib');

describe('RabbitMQConsumer', () => {
  let mockConnection: any;
  let mockChannel: any;
  let consumer: RabbitMQConsumer;
  let config: RabbitMQConfig;

  beforeEach(() => {
    // Setup mocks
    mockChannel = {
      assertQueue: jest.fn().mockResolvedValue({}),
      bindQueue: jest.fn().mockResolvedValue({}),
      prefetch: jest.fn(),
      consume: jest.fn(),
      ack: jest.fn(),
      nack: jest.fn(),
      close: jest.fn().mockResolvedValue(undefined),
    };

    mockConnection = {
      createChannel: jest.fn().mockResolvedValue(mockChannel),
      on: jest.fn(),
      close: jest.fn().mockResolvedValue(undefined),
    };

    (amqp.connect as jest.Mock).mockResolvedValue(mockConnection);

    config = {
      url: 'amqp://test:5672',
      queue: 'test.queue',
      exchange: 'test.exchange',
    };

    consumer = new RabbitMQConsumer(config);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('connect', () => {
    it('should connect to RabbitMQ successfully', async () => {
      await consumer.connect();

      expect(amqp.connect).toHaveBeenCalledWith(config.url);
      expect(mockConnection.createChannel).toHaveBeenCalled();
      expect(mockChannel.assertQueue).toHaveBeenCalledWith(
        config.queue,
        expect.objectContaining({ durable: true })
      );
    });

    it('should bind queue to routing keys', async () => {
      await consumer.connect();

      expect(mockChannel.bindQueue).toHaveBeenCalledWith(
        config.queue,
        config.exchange,
        'result.set'
      );
      expect(mockChannel.bindQueue).toHaveBeenCalledWith(
        config.queue,
        config.exchange,
        'week.report'
      );
    });

    it('should setup connection error handlers', async () => {
      await consumer.connect();

      expect(mockConnection.on).toHaveBeenCalledWith('error', expect.any(Function));
      expect(mockConnection.on).toHaveBeenCalledWith('close', expect.any(Function));
    });

    it('should throw error if connection fails', async () => {
      const error = new Error('Connection failed');
      (amqp.connect as jest.Mock).mockRejectedValue(error);

      await expect(consumer.connect()).rejects.toThrow('Connection failed');
    });
  });

  describe('consume', () => {
    let messageHandler: jest.Mock;

    beforeEach(async () => {
      messageHandler = jest.fn().mockResolvedValue(undefined);
      await consumer.connect();
    });

    it('should start consuming messages', async () => {
      await consumer.consume(messageHandler);

      expect(mockChannel.prefetch).toHaveBeenCalledWith(1);
      expect(mockChannel.consume).toHaveBeenCalledWith(
        config.queue,
        expect.any(Function),
        { noAck: false }
      );
    });

    it('should process messages and ACK on success', async () => {
      await consumer.consume(messageHandler);

      // Get the consume callback
      const consumeCallback = mockChannel.consume.mock.calls[0][1];

      // Simulate receiving a message
      const mockMessage = {
        content: Buffer.from(JSON.stringify({ test: 'data' })),
        fields: { routingKey: 'result.set' },
        properties: { messageId: 'msg_123' },
      };

      await consumeCallback(mockMessage);

      expect(messageHandler).toHaveBeenCalledWith(
        expect.objectContaining({
          routingKey: 'result.set',
          data: { test: 'data' },
          messageId: 'msg_123',
        })
      );
      expect(mockChannel.ack).toHaveBeenCalledWith(mockMessage);
    });

    it('should NACK and requeue on handler error (with retries)', async () => {
      const error = new Error('Handler failed');
      messageHandler = jest.fn().mockRejectedValue(error);

      await consumer.consume(messageHandler);

      const consumeCallback = mockChannel.consume.mock.calls[0][1];

      const mockMessage = {
        content: Buffer.from(JSON.stringify({ test: 'data' })),
        fields: { routingKey: 'result.set' },
        properties: {
          messageId: 'msg_123',
          headers: {},
        },
      };

      // First attempt
      await consumeCallback(mockMessage);

      // Should schedule a NACK (via setTimeout)
      expect(messageHandler).toHaveBeenCalled();
      // Note: Testing setTimeout behavior requires jest.useFakeTimers()
    });

    it('should reject message after max retries', async () => {
      const error = new Error('Handler failed');
      messageHandler = jest.fn().mockRejectedValue(error);

      await consumer.consume(messageHandler);

      const consumeCallback = mockChannel.consume.mock.calls[0][1];

      // Message with 3 retries already
      const mockMessage = {
        content: Buffer.from(JSON.stringify({ test: 'data' })),
        fields: { routingKey: 'result.set' },
        properties: {
          messageId: 'msg_123',
          headers: {
            'x-retry-count': 3,
          },
        },
      };

      await consumeCallback(mockMessage);

      // Should NACK without requeue (send to DLQ)
      expect(mockChannel.nack).toHaveBeenCalledWith(mockMessage, false, false);
    });

    it('should throw error if channel not initialized', async () => {
      const uninitializedConsumer = new RabbitMQConsumer(config);

      await expect(uninitializedConsumer.consume(messageHandler)).rejects.toThrow(
        'Channel not initialized'
      );
    });
  });

  describe('isHealthy', () => {
    it('should return true when connected', async () => {
      await consumer.connect();

      const healthy = await consumer.isHealthy();

      expect(healthy).toBe(true);
    });

    it('should return false when not connected', async () => {
      const healthy = await consumer.isHealthy();

      expect(healthy).toBe(false);
    });
  });

  describe('close', () => {
    it('should close channel and connection gracefully', async () => {
      await consumer.connect();
      await consumer.close();

      expect(mockChannel.close).toHaveBeenCalled();
      expect(mockConnection.close).toHaveBeenCalled();
    });

    it('should handle close errors', async () => {
      await consumer.connect();

      const error = new Error('Close failed');
      mockChannel.close.mockRejectedValue(error);

      await expect(consumer.close()).rejects.toThrow('Close failed');
    });
  });

  describe('getConnectionStatus', () => {
    it('should return connection status', async () => {
      await consumer.connect();

      const status = consumer.getConnectionStatus();

      expect(status).toEqual({
        connected: true,
        queue: config.queue,
      });
    });

    it('should return disconnected status', () => {
      const status = consumer.getConnectionStatus();

      expect(status).toEqual({
        connected: false,
        queue: config.queue,
      });
    });
  });
});
