import { WebClient } from '@slack/web-api';
import { NotificationAdapter, NotificationData, EventReport, WeeklyReport, ProfitabilityReport } from '../types';

export class SlackAdapter implements NotificationAdapter {
  private client: WebClient;
  private channel: string;
  private isInitialized: boolean = false;

  constructor(token: string, channel: string) {
    this.client = new WebClient(token);
    this.channel = channel;
  }

  /**
   * Initialize and verify Slack connection
   */
  async initialize(): Promise<void> {
    try {
      // Test authentication
      const authTest = await this.client.auth.test();
      console.log(`[Slack] Connected as bot: ${authTest.user}`);
      this.isInitialized = true;
    } catch (error) {
      console.error('[Slack] Failed to initialize:', error);
      this.isInitialized = false;
      throw error;
    }
  }

  /**
   * Send notification based on type
   */
  async send(type: string, data: NotificationData): Promise<void> {
    if (!this.isInitialized) {
      throw new Error('Slack adapter not initialized. Call initialize() first.');
    }

    try {
      if (type === 'event_report') {
        await this.sendEventReport(data as EventReport);
      } else if (type === 'weekly_report') {
        await this.sendWeeklyReport(data as WeeklyReport);
      } else if (type === 'profitability_report') {
        await this.sendProfitabilityReport(data as ProfitabilityReport);
      } else if (type === 'bet_placed') {
        await this.sendBetPlacedNotification(data);
      } else if (type === 'wallet_loaded') {
        await this.sendWalletLoadedNotification(data);
      } else {
        // Generic notification for any other type
        await this.sendGenericNotification(type, data);
      }
    } catch (error) {
      console.error(`[Slack] Failed to send ${type}:`, error);
      throw error;
    }
  }

  /**
   * Send Event Report notification (REQ10)
   */
  private async sendEventReport(report: EventReport): Promise<void> {
    const profitEmoji = report.profit >= 0 ? '💰' : '📉';
    const profitColor = report.profit >= 0 ? '#36a64f' : '#ff0000';

    const blocks = [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: `${profitEmoji} Event Result Report`,
          emoji: true,
        },
      },
      {
        type: 'section',
        fields: [
          {
            type: 'mrkdwn',
            text: `*Match:*\n${report.homeTeam} vs ${report.awayTeam}`,
          },
          {
            type: 'mrkdwn',
            text: `*Result:*\n${report.result}`,
          },
          {
            type: 'mrkdwn',
            text: `*Event ID:*\n\`${report.eventId}\``,
          },
          {
            type: 'mrkdwn',
            text: `*Profit:*\n$${report.profit.toFixed(2)} (${report.profitMargin.toFixed(2)}%)`,
          },
        ],
      },
      {
        type: 'divider',
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Betting Statistics:*\n• Total Bets: ${report.betsReceived}\n• Winning Bets: ${report.betsWon}\n• Total Staked: $${report.totalStaked.toFixed(2)}\n• Total Paid: $${report.totalPaid.toFixed(2)}`,
        },
      },
    ];

    await this.client.chat.postMessage({
      channel: this.channel,
      text: `Event Result: ${report.homeTeam} vs ${report.awayTeam}`,
      blocks,
      attachments: [
        {
          color: profitColor,
          fields: [
            {
              title: 'Net Profit',
              value: `$${report.profit.toFixed(2)}`,
              short: true,
            },
            {
              title: 'Profit Margin',
              value: `${report.profitMargin.toFixed(2)}%`,
              short: true,
            },
          ],
        },
      ],
    });

    console.log(`[Slack] Event report sent for ${report.eventId}`);
  }

  /**
   * Send Weekly Report notification (REQ11)
   */
  private async sendWeeklyReport(report: any): Promise<void> {
    // Extract data from new report format
    const summary = report.summary || {};
    const profitLoss = parseFloat(summary.profitLoss || '0');
    const profitMargin = summary.profitMargin || '0%';
    const weekStart = new Date(report.weekStart).toLocaleDateString();
    const weekEnd = new Date(report.weekEnd).toLocaleDateString();
    
    const profitEmoji = profitLoss >= 0 ? '📈' : '📉';
    const profitColor = profitLoss >= 0 ? '#36a64f' : '#ff0000';
    const profitSign = profitLoss >= 0 ? '+' : '';

    // Format top leagues
    const topLeaguesText = report.topLeagues && report.topLeagues.length > 0
      ? report.topLeagues.map((l: any) => 
          `• ${l.league}: $${l.profitLoss} (${l.totalBets} bets)`
        ).join('\n')
      : '• No data available';

    // Format top events
    const topEventsText = report.topEvents && report.topEvents.length > 0
      ? report.topEvents.map((e: any) => 
          `• ${e.match}\n  ${e.league} - $${e.totalStaked} staked (${e.totalBets} bets)`
        ).join('\n\n')
      : '• No events available';

    const blocks = [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: `${profitEmoji} Weekly Profitability Report`,
          emoji: true,
        },
      },
      {
        type: 'section',
        fields: [
          {
            type: 'mrkdwn',
            text: `*📅 Week Period:*\n${weekStart} to ${weekEnd}`,
          },
          {
            type: 'mrkdwn',
            text: `*💰 Net Profit/Loss:*\n${profitSign}$${Math.abs(profitLoss).toFixed(2)} (${profitMargin})`,
          },
        ],
      },
      {
        type: 'divider',
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*📊 Summary Statistics:*\n• Total Events: ${summary.totalEvents || 0}\n• Total Bets: ${summary.totalBets || 0}\n• Total Staked: $${summary.totalStaked || '0.00'}\n• Total Paid Out: $${summary.totalPaidOut || '0.00'}`,
        },
      },
      {
        type: 'divider',
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*🏆 Top Leagues by Profit:*\n${topLeaguesText}`,
        },
      },
      {
        type: 'divider',
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*⚽ Top Events by Volume:*\n${topEventsText}`,
        },
      },
    ];

    await this.client.chat.postMessage({
      channel: this.channel,
      text: `Weekly Report: ${report.weekStart} - ${report.weekEnd}`,
      blocks,
      attachments: [
        {
          color: profitColor,
          fields: [
            {
              title: 'Net Profit',
              value: `$${report.profit.toFixed(2)}`,
              short: true,
            },
            {
              title: 'Profit Margin',
              value: `${report.profitMargin.toFixed(2)}%`,
              short: true,
            },
          ],
        },
      ],
    });

    console.log(`[Slack] Weekly report sent for ${report.weekStart} - ${report.weekEnd}`);
  }

  /**
   * Send Profitability Report notification
   */
  private async sendProfitabilityReport(report: ProfitabilityReport): Promise<void> {
    const profitability = parseFloat(report.metrics.profitability.toString());
    const profitMargin = parseFloat(report.metrics.profitMargin);

    const profitEmoji = profitability >= 0 ? '💰' : '⚠️';
    const profitColor = profitability >= 0 ? '#36a64f' : '#ff0000';
    const trendEmoji = profitability >= 0 ? '📈' : '📉';

    const blocks = [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: `${profitEmoji} Reporte de Rentabilidad`,
          emoji: true,
        },
      },
      {
        type: 'section',
        fields: [
          {
            type: 'mrkdwn',
            text: `*Evento:*\n${report.event.homeTeam} vs ${report.event.awayTeam}`,
          },
          {
            type: 'mrkdwn',
            text: `*Liga:*\n${report.event.league}`,
          },
          {
            type: 'mrkdwn',
            text: `*Resultado:*\n${report.event.result.home} - ${report.event.result.away}`,
          },
          {
            type: 'mrkdwn',
            text: `*Ganador:*\n${report.event.winningOption.toUpperCase()}`,
          },
        ],
      },
      {
        type: 'divider',
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*📊 Estadísticas de Apuestas:*\n• Total de apuestas: ${report.metrics.totalBets}\n• Apuestas ganadoras: ${report.metrics.winningBets}\n• Apuestas perdedoras: ${report.metrics.losingBets}`,
        },
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*💵 Análisis Financiero:*\n• Monto total recibido: $${report.metrics.totalStaked.toFixed(2)}\n• Monto total pagado: $${report.metrics.totalPaidOut.toFixed(2)}`,
        },
      },
      {
        type: 'divider',
      },
      {
        type: 'section',
        fields: [
          {
            type: 'mrkdwn',
            text: `*${trendEmoji} Rentabilidad:*\n${profitability >= 0 ? '+' : ''}$${profitability.toFixed(2)}`,
          },
          {
            type: 'mrkdwn',
            text: `*Margen:*\n${profitMargin >= 0 ? '+' : ''}${profitMargin}%`,
          },
        ],
      },
    ];

    // Enviar al canal "rentabilidad"
    await this.client.chat.postMessage({
      channel: 'rentabilidad',
      text: `Reporte de Rentabilidad: ${report.event.homeTeam} vs ${report.event.awayTeam}`,
      blocks,
      attachments: [
        {
          color: profitColor,
          fields: [
            {
              title: 'Rentabilidad Neta',
              value: `${profitability >= 0 ? '+' : ''}$${profitability.toFixed(2)}`,
              short: true,
            },
            {
              title: 'Margen de Ganancia',
              value: `${profitMargin >= 0 ? '+' : ''}${profitMargin}%`,
              short: true,
            },
            {
              title: 'Total Apostado',
              value: `$${report.metrics.totalStaked.toFixed(2)}`,
              short: true,
            },
            {
              title: 'Total Pagado',
              value: `$${report.metrics.totalPaidOut.toFixed(2)}`,
              short: true,
            },
          ],
        },
      ],
    });

    console.log(`[Slack] Profitability report sent for event ${report.event.id} to #rentabilidad`);
  }

  /**
   * Send Bet Placed notification
   */
  private async sendBetPlacedNotification(data: any): Promise<void> {
    const blocks = [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `🎲 *New Bet Placed*\n\n*Event:* ${data.eventName}\n*Option:* ${data.option}\n*Amount:* $${data.amount}\n*Odds:* ${data.oddValue}\n*Potential Win:* $${data.potentialWin.toFixed(2)}\n*User ID:* \`${data.userId}\``,
        },
      },
    ];

    await this.client.chat.postMessage({
      channel: this.channel,
      text: `New bet placed: ${data.eventName}`,
      blocks,
    });

    console.log(`[Slack] Bet placed notification sent for bet ${data.betId}`);
  }

  /**
   * Send Wallet Loaded notification
   */
  private async sendWalletLoadedNotification(data: any): Promise<void> {
    const blocks = [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `💳 *Wallet Loaded*\n\n*Amount:* $${data.amount}\n*New Balance:* $${data.newBalance}\n*Transaction ID:* \`${data.transactionId}\`\n*User ID:* \`${data.userId}\``,
        },
      },
    ];

    await this.client.chat.postMessage({
      channel: this.channel,
      text: `Wallet loaded: $${data.amount}`,
      blocks,
    });

    console.log(`[Slack] Wallet loaded notification sent for user ${data.userId}`);
  }

  /**
   * Send generic notification
   */
  private async sendGenericNotification(type: string, data: any): Promise<void> {
    const message = `📢 *Notification: ${type}*\n\n\`\`\`${JSON.stringify(data, null, 2)}\`\`\``;

    await this.client.chat.postMessage({
      channel: this.channel,
      text: `Notification: ${type}`,
      blocks: [
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: message,
          },
        },
      ],
    });

    console.log(`[Slack] Generic notification sent for type ${type}`);
  }

  /**
   * Get adapter name
   */
  getName(): string {
    return 'SlackAdapter';
  }

  /**
   * Check if adapter is healthy
   */
  async isHealthy(): Promise<boolean> {
    try {
      if (!this.isInitialized) {
        return false;
      }
      // Ping Slack API
      const result = await this.client.auth.test();
      return result.ok === true;
    } catch (error) {
      console.error('[Slack] Health check failed:', error);
      return false;
    }
  }
}
