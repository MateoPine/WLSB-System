const express = require('express');
const PlaceBetUseCase = require('../use-cases/PlaceBetUseCase');
const GetBalanceUseCase = require('../use-cases/GetBalanceUseCase');
const LoadWalletUseCase = require('../use-cases/LoadWalletUseCase');

const router = express.Router();

/**
 * POST /internal/bets
 * 
 * Crear una apuesta
 * Body: { userId, eventId, option, amount }
 */
router.post('/bets', async (req, res) => {
  try {
    const { userId, eventId, option, amount } = req.body;
    
    // Validación de input
    if (!userId || !eventId || !option || !amount) {
      return res.status(400).json({
        error: 'Missing required fields: userId, eventId, option, amount'
      });
    }
    
    const bet = await PlaceBetUseCase.execute(userId, eventId, option, parseFloat(amount));
    
    res.status(201).json({
      success: true,
      bet: {
        id: bet.id,
        eventId: bet.event_id,
        option: bet.option,
        amount: parseFloat(bet.amount),
        oddValue: parseFloat(bet.odd_value),
        potentialWin: parseFloat(bet.potential_win),
        status: bet.status,
        placedAt: bet.placed_at
      }
    });
  } catch (error) {
    console.error('[PlaceBet] Error:', error.message);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /internal/wallet/:email
 * 
 * Obtener balance de usuario por email
 */
router.get('/wallet/:email', async (req, res) => {
  try {
    const { email } = req.params;
    
    const balance = await GetBalanceUseCase.execute(email);
    
    res.json({
      success: true,
      ...balance
    });
  } catch (error) {
    console.error('[GetBalance] Error:', error.message);
    
    const statusCode = error.message.includes('not found') ? 404 : 400;
    
    res.status(statusCode).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /internal/wallet/load
 * 
 * Cargar dinero a wallet
 * Body: { userId, amount, token }
 */
router.post('/wallet/load', async (req, res) => {
  try {
    const { userId, amount, token } = req.body;
    
    if (!userId || !amount || !token) {
      return res.status(400).json({
        error: 'Missing required fields: userId, amount, token'
      });
    }
    
    const result = await LoadWalletUseCase.execute(userId, parseFloat(amount), token);
    
    res.json(result);
  } catch (error) {
    console.error('[LoadWallet] Error:', error.message);
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

module.exports = router;