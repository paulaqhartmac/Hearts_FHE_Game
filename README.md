# Confidential Hearts Card Game

Confidential Hearts is not just a card game; it's an innovative blend of fun and security, powered by **Zama's Fully Homomorphic Encryption technology**. Imagine playing a classic card game where your strategies remain hidden from opponents, even during card exchanges. This game enables players to partially encrypt their hands, ensuring your tactics stay under wraps while you enjoy an exhilarating match.

## The Challenge

In traditional card games like Hearts, players can easily deduce your strategies and tactics based on the cards you hold or discard. This transparency creates a competitive disadvantage for players who prefer a more strategic approach. The common pain point is the lack of privacy during gameplay—a problem that can dampen the thrill of competition and strategic planning.

## Zama's FHE as the Solution

Zama's Fully Homomorphic Encryption (FHE) provides a groundbreaking solution to this issue, allowing players to maintain the confidentiality of their card strategies. Using Zama’s open-source libraries like **Concrete** and **TFHE-rs**, we've implemented a secure mechanism where players can encrypt their hands and exchange cards without revealing their complete strategies. This means opponents can’t see your exact hand or anticipate your moves, creating a richer and more immersive social gaming experience.

## Core Features

- **Encrypted Hands:** Each player's hand is encrypted, allowing for a confidential gaming experience.
- **Secure Card Exchange:** Card exchanges occur in encrypted form, preventing opponents from gaining insights into your hand.
- **Homomorphic Scoring:** Special scoring (especially for Hearts and Queen of Spades) can be computed homomorphically, ensuring scores can be tallied without revealing private information.
- **Classic & Social Gameplay:** Designed for up to four players, this game encourages social interaction while protecting individual strategies.
- **User-friendly Interface:** Designed with a classic social gathering theme, the game offers easy navigation and engagement.

## Technology Stack

The Confidential Hearts Card Game utilizes a robust set of technologies to ensure an engaging and secure experience. The primary components include:

- **Zama FHE SDK (Concrete, TFHE-rs)**
- **Node.js**
- **Hardhat/Foundry for smart contract development**
- **Solidity for Ethereum-based smart contracts**

## Project Structure

Here's a glimpse of the project directory structure:

```
Confidential_Hearts/
│
├── contracts/
│   └── Hearts_FHE_Game.sol
│
├── src/
│   ├── gameLogic.js
│   └── interface.js
│
├── tests/
│   └── gameTests.js
│
├── package.json
└── README.md
```

## Installation Instructions

To set up the Confidential Hearts Card Game, follow these steps:

1. **Download the project files** to your local machine (ensure you do not use `git clone`).
2. Open your terminal and navigate to the project directory.
3. Ensure you have **Node.js** and **Hardhat/Foundry** installed on your system.
4. Run the command:
   ```bash
   npm install
   ```
   This command will fetch all the necessary dependencies, including the Zama FHE libraries required for the project.

## Build & Run Guide

Once you have installed the required dependencies, you can build and run the game using the following commands:

1. **Compile the smart contracts:**
   ```bash
   npx hardhat compile
   ```

2. **Run the tests to ensure everything is functioning correctly:**
   ```bash
   npx hardhat test
   ```

3. **Start the game:**
   ```bash
   node src/interface.js
   ```

This sequence of commands will compile your contracts, run the necessary tests to validate functionality, and finally launch the game interface for players to enjoy.

## Acknowledgements

### Powered by Zama

We extend our gratitude to the Zama team for their pioneering work in the field of encryption technology. Their open-source tools made it possible to create secure, confidential gaming experiences—transforming how we think about strategy and privacy in multiplayer environments.

---

Embrace the excitement of Confidential Hearts while enjoying the peace of mind that comes with encrypted gameplay. Gather your friends, strategize in secrecy, and may the best player win—without revealing a single card!
