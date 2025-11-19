import { BetOption } from '../enums';

/**
 * Input to set the result of an event
 */
export interface SetResultInput {
  eventId: string;
  homeGoals: number;
  awayGoals: number;
}

/**
 * Output from the SetResult service
 */
export interface SetResultOutput {
  success: boolean;
  message: string;
  result: {
    eventId: string;
    homeGoals: number;
    awayGoals: number;
    winningOption: BetOption;
    totalBets: number;
    winningBets: number;
    losingBets: number;
    totalStaked: number;
    totalPaidOut: number;
    operatorProfitLoss: number;
  };
}
