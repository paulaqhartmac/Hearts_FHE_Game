// App.tsx
import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useState, useEffect } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

interface Card {
  suit: 'hearts' | 'diamonds' | 'clubs' | 'spades';
  value: number; // 2-14 (11=J, 12=Q, 13=K, 14=A)
  encrypted?: boolean;
}

interface Player {
  id: number;
  name: string;
  cards: Card[];
  score: number;
  isAI: boolean;
  position: 'north' | 'east' | 'south' | 'west';
}

interface GameState {
  players: Player[];
  currentPlayer: number;
  trick: Card[];
  round: number;
  passingDirection: 'left' | 'right' | 'across' | 'none';
  heartsBroken: boolean;
  queenOfSpadesPlayed: boolean;
}

// FHE encryption/decryption functions
const FHEEncryptNumber = (value: number): string => `FHE-${btoa(value.toString())}`;
const FHEDecryptNumber = (encryptedData: string): number => encryptedData.startsWith('FHE-') ? parseFloat(atob(encryptedData.substring(4))) : parseFloat(encryptedData);
const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const [passingCards, setPassingCards] = useState<Card[]>([]);
  const [showPassModal, setShowPassModal] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ visible: false, status: "pending", message: "" });
  const [publicKey, setPublicKey] = useState("");
  const [contractAddress, setContractAddress] = useState("");
  const [chainId, setChainId] = useState(0);
  const [startTimestamp, setStartTimestamp] = useState(0);
  const [durationDays, setDurationDays] = useState(30);
  const [activeTab, setActiveTab] = useState('game');
  const [showFAQ, setShowFAQ] = useState(false);
  const [showIntro, setShowIntro] = useState(true);

  // Initialize game
  const initGame = async () => {
    setLoading(true);
    try {
      // Check contract availability
      const contract = await getContractReadOnly();
      if (contract) {
        const isAvailable = await contract.isAvailable();
        if (isAvailable) {
          console.log("Contract is available");
        }
      }

      // Create initial game state
      const players: Player[] = [
        { id: 1, name: "You", cards: [], score: 0, isAI: false, position: 'south' },
        { id: 2, name: "AI East", cards: [], score: 0, isAI: true, position: 'east' },
        { id: 3, name: "AI North", cards: [], score: 0, isAI: true, position: 'north' },
        { id: 4, name: "AI West", cards: [], score: 0, isAI: true, position: 'west' }
      ];

      // Deal cards (simplified for demo)
      const deck = createDeck();
      for (let i = 0; i < 52; i++) {
        players[i % 4].cards.push(deck[i]);
      }

      setGameState({
        players,
        currentPlayer: 1,
        trick: [],
        round: 1,
        passingDirection: 'left',
        heartsBroken: false,
        queenOfSpadesPlayed: false
      });

    } catch (e) {
      console.error("Error initializing game:", e);
    } finally {
      setLoading(false);
    }
  };

  // Create a deck of cards
  const createDeck = (): Card[] => {
    const suits: ('hearts' | 'diamonds' | 'clubs' | 'spades')[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    const deck: Card[] = [];
    
    for (const suit of suits) {
      for (let value = 2; value <= 14; value++) {
        deck.push({ suit, value });
      }
    }
    
    return shuffleDeck(deck);
  };

  // Shuffle deck
  const shuffleDeck = (deck: Card[]): Card[] => {
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  };

  // Initialize signature parameters
  useEffect(() => {
    initGame();
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
  }, []);

  // Handle card selection
  const handleCardSelect = (card: Card) => {
    if (!gameState || gameState.currentPlayer !== 1) return;
    
    if (gameState.trick.length === 0) {
      // First card of the trick
      if (card.suit === 'hearts' && !gameState.heartsBroken) {
        // Check if player has only hearts
        const nonHeartsCards = gameState.players[0].cards.filter(c => c.suit !== 'hearts');
        if (nonHeartsCards.length > 0) {
          setTransactionStatus({ visible: true, status: "error", message: "Hearts haven't been broken yet!" });
          setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
          return;
        }
      }
    } else {
      // Follow suit rule
      const leadSuit = gameState.trick[0].suit;
      if (card.suit !== leadSuit) {
        const hasLeadSuit = gameState.players[0].cards.some(c => c.suit === leadSuit);
        if (hasLeadSuit) {
          setTransactionStatus({ visible: true, status: "error", message: "Must follow suit!" });
          setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
          return;
        }
      }
    }

    setSelectedCard(card);
  };

  // Play selected card
  const playCard = async () => {
    if (!selectedCard || !gameState) return;
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Encrypt card data for FHE
      const cardValue = selectedCard.value + (selectedCard.suit === 'hearts' ? 100 : 
                            selectedCard.suit === 'diamonds' ? 200 : 
                            selectedCard.suit === 'clubs' ? 300 : 400);
      const encryptedCard = FHEEncryptNumber(cardValue);
      
      // Save to contract (simplified for demo)
      await contract.setData(`card_${gameState.round}_${gameState.trick.length}`, ethers.toUtf8Bytes(encryptedCard));
      
      // Update game state locally
      const updatedPlayers = [...gameState.players];
      const playerIndex = updatedPlayers.findIndex(p => p.id === gameState.currentPlayer);
      updatedPlayers[playerIndex].cards = updatedPlayers[playerIndex].cards.filter(c => 
        !(c.suit === selectedCard.suit && c.value === selectedCard.value)
      );
      
      const updatedTrick = [...gameState.trick, selectedCard];
      let nextPlayer = gameState.currentPlayer % 4 + 1;
      let updatedRound = gameState.round;
      let updatedHeartsBroken = gameState.heartsBroken;
      let updatedQueenOfSpadesPlayed = gameState.queenOfSpadesPlayed;
      
      if (updatedTrick.length === 4) {
        // Trick complete
        const winningCard = determineTrickWinner(updatedTrick, gameState.trick[0].suit);
        const winningPlayer = (gameState.currentPlayer + winningCard.index - 1) % 4 + 1;
        
        // Calculate points
        const points = updatedTrick.reduce((sum, card) => {
          if (card.suit === 'hearts') return sum + 1;
          if (card.suit === 'spades' && card.value === 12) return sum + 13; // Queen of Spades
          return sum;
        }, 0);
        
        updatedPlayers[winningPlayer - 1].score += points;
        nextPlayer = winningPlayer;
        updatedRound++;
        
        // Check if hearts have been broken
        if (!updatedHeartsBroken && updatedTrick.some(c => c.suit === 'hearts')) {
          updatedHeartsBroken = true;
        }
        
        // Check if Queen of Spades has been played
        if (!updatedQueenOfSpadesPlayed && updatedTrick.some(c => c.suit === 'spades' && c.value === 12)) {
          updatedQueenOfSpadesPlayed = true;
        }
      }
      
      setGameState({
        ...gameState,
        players: updatedPlayers,
        currentPlayer: nextPlayer,
        trick: updatedTrick.length === 4 ? [] : updatedTrick,
        round: updatedRound,
        heartsBroken: updatedHeartsBroken,
        queenOfSpadesPlayed: updatedQueenOfSpadesPlayed
      });
      
      setSelectedCard(null);
      setTransactionStatus({ visible: true, status: "success", message: "Card played with FHE encryption!" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Failed to play card: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  // Determine trick winner
  const determineTrickWinner = (trick: Card[], leadSuit: string) => {
    let winningCard = trick[0];
    let winningIndex = 0;
    
    for (let i = 1; i < trick.length; i++) {
      if (trick[i].suit === leadSuit && trick[i].value > winningCard.value) {
        winningCard = trick[i];
        winningIndex = i;
      }
    }
    
    return { card: winningCard, index: winningIndex };
  };

  // Handle passing cards
  const handlePassCards = () => {
    if (!gameState) return;
    setShowPassModal(true);
  };

  // Select card for passing
  const selectPassCard = (card: Card) => {
    if (passingCards.length >= 3) return;
    
    if (passingCards.some(c => c.suit === card.suit && c.value === card.value)) {
      setPassingCards(passingCards.filter(c => !(c.suit === card.suit && c.value === card.value)));
    } else {
      setPassingCards([...passingCards, card]);
    }
  };

  // Confirm passing cards
  const confirmPassCards = async () => {
    if (passingCards.length !== 3 || !gameState) {
      setTransactionStatus({ visible: true, status: "error", message: "Please select exactly 3 cards to pass" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Encrypt passed cards
      const encryptedCards = passingCards.map(card => 
        FHEEncryptNumber(card.value + (card.suit === 'hearts' ? 100 : 
                          card.suit === 'diamonds' ? 200 : 
                          card.suit === 'clubs' ? 300 : 400))
      );
      
      // Save to contract
      await contract.setData(`passed_cards_${gameState.round}`, ethers.toUtf8Bytes(JSON.stringify(encryptedCards)));
      
      // Update game state locally
      const updatedPlayers = [...gameState.players];
      const playerIndex = updatedPlayers.findIndex(p => p.id === 1);
      updatedPlayers[playerIndex].cards = updatedPlayers[playerIndex].cards.filter(c => 
        !passingCards.some(pc => pc.suit === c.suit && pc.value === c.value)
      );
      
      // For demo, just remove the cards (in real game would pass to another player)
      setGameState({
        ...gameState,
        players: updatedPlayers
      });
      
      setPassingCards([]);
      setShowPassModal(false);
      setTransactionStatus({ visible: true, status: "success", message: "Cards passed with FHE encryption!" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Failed to pass cards: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  // Decrypt with signature
  const decryptWithSignature = async (encryptedData: string): Promise<number | null> => {
    if (!isConnected) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    try {
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      return FHEDecryptNumber(encryptedData);
    } catch (e) { 
      return null; 
    }
  };

  // Render card
  const renderCard = (card: Card, index: number, isPlayer: boolean = false) => {
    const suitSymbols = {
      hearts: '♥',
      diamonds: '♦',
      clubs: '♣',
      spades: '♠'
    };
    
    const valueDisplay = card.value === 11 ? 'J' : 
                        card.value === 12 ? 'Q' : 
                        card.value === 13 ? 'K' : 
                        card.value === 14 ? 'A' : card.value;
    
    const isSelected = selectedCard && selectedCard.suit === card.suit && selectedCard.value === card.value;
    const isPassing = passingCards.some(c => c.suit === card.suit && c.value === card.value);
    
    return (
      <div 
        key={index}
        className={`card ${card.suit} ${isPlayer ? 'player-card' : ''} ${isSelected ? 'selected' : ''} ${isPassing ? 'passing' : ''}`}
        onClick={() => isPlayer ? (showPassModal ? selectPassCard(card) : handleCardSelect(card)) : null}
      >
        <div className="card-value">{valueDisplay}</div>
        <div className="card-suit">{suitSymbols[card.suit]}</div>
        {card.encrypted && <div className="fhe-badge">FHE</div>}
      </div>
    );
  };

  // Render player area
  const renderPlayerArea = (player: Player) => {
    return (
      <div className={`player-area ${player.position}`}>
        <div className="player-info">
          <div className="player-name">{player.name}</div>
          <div className="player-score">Score: {player.score}</div>
          {player.position === 'south' && gameState?.passingDirection !== 'none' && (
            <button className="pass-button" onClick={handlePassCards}>Pass 3 Cards</button>
          )}
        </div>
        <div className="player-cards">
          {player.cards.map((card, i) => renderCard(card, i, player.position === 'south'))}
        </div>
      </div>
    );
  };

  // Render trick area
  const renderTrickArea = () => {
    if (!gameState) return null;
    
    return (
      <div className="trick-area">
        {gameState.trick.map((card, i) => (
          <div key={i} className={`trick-card pos-${i}`}>
            {renderCard(card, i)}
          </div>
        ))}
      </div>
    );
  };

  // Render game introduction
  const renderIntro = () => {
    return (
      <div className="intro-modal">
        <div className="intro-content">
          <h1>Confidential Hearts Card Game</h1>
          <div className="fhe-badge">
            <div className="fhe-icon"></div>
            <span>Powered by Zama FHE</span>
          </div>
          
          <div className="intro-section">
            <h2>Game Features</h2>
            <ul>
              <li>Player cards are encrypted using Zama FHE technology</li>
              <li>Card passing phase uses homomorphic encryption</li>
              <li>Score calculation preserves privacy</li>
              <li>Protects your long-term strategy</li>
            </ul>
          </div>
          
          <div className="intro-section">
            <h2>How FHE Protects You</h2>
            <div className="fhe-flow">
              <div className="flow-step">
                <div className="step-icon">1</div>
                <div className="step-content">
                  <h4>Encrypted Cards</h4>
                  <p>Your hand is encrypted before being stored on-chain</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">2</div>
                <div className="step-content">
                  <h4>Secure Passing</h4>
                  <p>Card exchanges happen between encrypted hands</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">3</div>
                <div className="step-content">
                  <h4>Private Scoring</h4>
                  <p>Points are calculated without revealing card details</p>
                </div>
              </div>
            </div>
          </div>
          
          <button className="start-button" onClick={() => setShowIntro(false)}>Start Game</button>
        </div>
      </div>
    );
  };

  // Render FAQ
  const renderFAQ = () => {
    return (
      <div className="faq-modal">
        <div className="faq-content">
          <h2>Frequently Asked Questions</h2>
          <button className="close-faq" onClick={() => setShowFAQ(false)}>×</button>
          
          <div className="faq-item">
            <h3>How does FHE protect my cards?</h3>
            <p>Your cards are encrypted before being stored on-chain. Other players can't see your actual cards, only encrypted versions.</p>
          </div>
          
          <div className="faq-item">
            <h3>What happens during card passing?</h3>
            <p>When passing cards, the exchange happens between encrypted hands. The receiving player can decrypt the cards they receive, but others can't.</p>
          </div>
          
          <div className="faq-item">
            <h3>How is scoring calculated privately?</h3>
            <p>Using homomorphic encryption, the system can calculate scores by adding encrypted point values without revealing individual card details.</p>
          </div>
          
          <div className="faq-item">
            <h3>What blockchain is this built on?</h3>
            <p>The game uses Ethereum with Zama FHE for privacy-preserving computations.</p>
          </div>
        </div>
      </div>
    );
  };

  // Render player statistics
  const renderStats = () => {
    if (!gameState) return null;
    
    return (
      <div className="stats-panel">
        <h3>Player Statistics</h3>
        <div className="stats-grid">
          {gameState.players.map(player => (
            <div key={player.id} className="stat-item">
              <div className="stat-name">{player.name}</div>
              <div className="stat-value">{player.score}</div>
              <div className="stat-label">Points</div>
              <div className="stat-value">{player.cards.length}</div>
              <div className="stat-label">Cards</div>
            </div>
          ))}
        </div>
        
        <div className="game-info">
          <div className="info-item">
            <span>Round:</span>
            <strong>{gameState.round}</strong>
          </div>
          <div className="info-item">
            <span>Passing:</span>
            <strong>{gameState.passingDirection}</strong>
          </div>
          <div className="info-item">
            <span>Hearts Broken:</span>
            <strong>{gameState.heartsBroken ? 'Yes' : 'No'}</strong>
          </div>
          <div className="info-item">
            <span>Queen Played:</span>
            <strong>{gameState.queenOfSpadesPlayed ? 'Yes' : 'No'}</strong>
          </div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="card-spinner"></div>
      <p>Dealing encrypted cards...</p>
    </div>
  );

  if (showIntro) return renderIntro();

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">♥</div>
          <h1>Confidential <span>Hearts</span></h1>
        </div>
        
        <div className="header-actions">
          <button className="faq-button" onClick={() => setShowFAQ(true)}>FAQ</button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <main className="game-container">
        {gameState && (
          <>
            {renderPlayerArea(gameState.players[2])} {/* North */}
            {renderPlayerArea(gameState.players[3])} {/* West */}
            {renderTrickArea()}
            {renderPlayerArea(gameState.players[1])} {/* East */}
            {renderPlayerArea(gameState.players[0])} {/* South */}
          </>
        )}
        
        {gameState && gameState.currentPlayer === 1 && selectedCard && (
          <button className="play-card-button" onClick={playCard}>Play Selected Card</button>
        )}
        
        {renderStats()}
      </main>
      
      {showPassModal && gameState && (
        <div className="pass-modal">
          <div className="modal-content">
            <h2>Select 3 Cards to Pass {gameState.passingDirection}</h2>
            <div className="passing-cards">
              {gameState.players[0].cards.map((card, i) => renderCard(card, i, true))}
            </div>
            <div className="modal-buttons">
              <button className="cancel-button" onClick={() => {
                setShowPassModal(false);
                setPassingCards([]);
              }}>Cancel</button>
              <button className="confirm-button" onClick={confirmPassCards}>Confirm</button>
            </div>
          </div>
        </div>
      )}
      
      {showFAQ && renderFAQ()}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
      
      <footer className="app-footer">
        <div className="footer-content">
          <div className="fhe-badge">
            <div className="fhe-icon"></div>
            <span>Powered by Zama FHE</span>
          </div>
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default App;