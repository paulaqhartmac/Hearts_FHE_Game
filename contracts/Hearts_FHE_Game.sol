pragma solidity ^0.8.24;
import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract HeartsFHEGame is SepoliaConfig {
    using FHE for euint32;
    using FHE for ebool;

    address public owner;
    mapping(address => bool) public isProvider;
    bool public paused;
    uint256 public cooldownSeconds;
    mapping(address => uint256) public lastSubmissionTime;
    mapping(address => uint256) public lastDecryptionRequestTime;
    uint256 public currentBatchId;
    bool public batchOpen;

    struct DecryptionContext {
        uint256 batchId;
        bytes32 stateHash;
        bool processed;
    }
    mapping(uint256 => DecryptionContext) public decryptionContexts;

    mapping(uint256 => mapping(address => euint32)) public encryptedHand; // batchId => player => encryptedHand
    mapping(uint256 => mapping(address => euint32)) public encryptedCardToPass; // batchId => player => encryptedCardToPass
    mapping(uint256 => mapping(address => euint32)) public encryptedPlayedCard; // batchId => player => encryptedPlayedCard
    mapping(uint256 => mapping(address => euint32)) public encryptedScore; // batchId => player => encryptedScore

    mapping(uint256 => address[4]) public playersInBatch; // batchId => [player1, player2, player3, player4]
    uint256 public numPlayersInCurrentBatch;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event ProviderAdded(address indexed provider);
    event ProviderRemoved(address indexed provider);
    event Paused(address account);
    event Unpaused(address account);
    event CooldownSecondsSet(uint256 oldCooldown, uint256 newCooldown);
    event BatchOpened(uint256 batchId);
    event BatchClosed(uint256 batchId);
    event CardSubmitted(uint256 indexed batchId, address indexed player, uint256 cardType, euint32 encryptedValue);
    event DecryptionRequested(uint256 indexed requestId, uint256 indexed batchId);
    event DecryptionCompleted(uint256 indexed requestId, uint256 indexed batchId, uint256[4] scores);

    error NotOwner();
    error NotProvider();
    error PausedError();
    error CooldownActive();
    error BatchNotOpen();
    error BatchFull();
    error PlayerNotInBatch();
    error InvalidBatchState();
    error ReplayAttempt();
    error StateMismatch();
    error InvalidNumberOfPlayers();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyProvider() {
        if (!isProvider[msg.sender]) revert NotProvider();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert PausedError();
        _;
    }

    modifier checkSubmissionCooldown() {
        if (block.timestamp < lastSubmissionTime[msg.sender] + cooldownSeconds) {
            revert CooldownActive();
        }
        _;
    }

    modifier checkDecryptionCooldown() {
        if (block.timestamp < lastDecryptionRequestTime[msg.sender] + cooldownSeconds) {
            revert CooldownActive();
        }
        _;
    }

    constructor() {
        owner = msg.sender;
        isProvider[owner] = true;
        emit ProviderAdded(owner);
        cooldownSeconds = 30; // Default cooldown
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "New owner is zero address");
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    function addProvider(address provider) external onlyOwner {
        if (!isProvider[provider]) {
            isProvider[provider] = true;
            emit ProviderAdded(provider);
        }
    }

    function removeProvider(address provider) external onlyOwner {
        if (isProvider[provider]) {
            isProvider[provider] = false;
            emit ProviderRemoved(provider);
        }
    }

    function pause() external onlyOwner whenNotPaused {
        paused = true;
        emit Paused(msg.sender);
    }

    function unpause() external onlyOwner {
        paused = false;
        emit Unpaused(msg.sender);
    }

    function setCooldownSeconds(uint256 newCooldown) external onlyOwner {
        require(newCooldown > 0, "Cooldown must be positive");
        emit CooldownSecondsSet(cooldownSeconds, newCooldown);
        cooldownSeconds = newCooldown;
    }

    function openBatch() external onlyProvider whenNotPaused {
        if (batchOpen) revert InvalidBatchState();
        currentBatchId++;
        batchOpen = true;
        numPlayersInCurrentBatch = 0;
        emit BatchOpened(currentBatchId);
    }

    function closeBatch() external onlyProvider whenNotPaused {
        if (!batchOpen) revert InvalidBatchState();
        if (numPlayersInCurrentBatch != 4) revert InvalidNumberOfPlayers();
        batchOpen = false;
        emit BatchClosed(currentBatchId);
    }

    function joinBatch() external whenNotPaused checkSubmissionCooldown {
        if (!batchOpen) revert BatchNotOpen();
        if (numPlayersInCurrentBatch >= 4) revert BatchFull();
        if (isPlayerInBatch(msg.sender, currentBatchId)) revert PlayerNotInBatch(); // Already joined
        playersInBatch[currentBatchId][numPlayersInCurrentBatch] = msg.sender;
        numPlayersInCurrentBatch++;
        lastSubmissionTime[msg.sender] = block.timestamp;
    }

    function isPlayerInBatch(address player, uint256 batchId) public view returns (bool) {
        for (uint i = 0; i < 4; i++) {
            if (playersInBatch[batchId][i] == player) {
                return true;
            }
        }
        return false;
    }

    function submitEncryptedHand(euint32 _encryptedHand) external onlyProvider whenNotPaused checkSubmissionCooldown {
        if (!batchOpen) revert BatchNotOpen();
        if (!isPlayerInBatch(msg.sender, currentBatchId)) revert PlayerNotInBatch();
        encryptedHand[currentBatchId][msg.sender] = _encryptedHand;
        lastSubmissionTime[msg.sender] = block.timestamp;
        emit CardSubmitted(currentBatchId, msg.sender, 0, _encryptedHand); // 0 for hand
    }

    function submitEncryptedCardToPass(euint32 _encryptedCard) external onlyProvider whenNotPaused checkSubmissionCooldown {
        if (!batchOpen) revert BatchNotOpen();
        if (!isPlayerInBatch(msg.sender, currentBatchId)) revert PlayerNotInBatch();
        encryptedCardToPass[currentBatchId][msg.sender] = _encryptedCard;
        lastSubmissionTime[msg.sender] = block.timestamp;
        emit CardSubmitted(currentBatchId, msg.sender, 1, _encryptedCard); // 1 for card to pass
    }

    function submitEncryptedPlayedCard(euint32 _encryptedCard) external onlyProvider whenNotPaused checkSubmissionCooldown {
        if (!batchOpen) revert BatchNotOpen();
        if (!isPlayerInBatch(msg.sender, currentBatchId)) revert PlayerNotInBatch();
        encryptedPlayedCard[currentBatchId][msg.sender] = _encryptedCard;
        lastSubmissionTime[msg.sender] = block.timestamp;
        emit CardSubmitted(currentBatchId, msg.sender, 2, _encryptedCard); // 2 for played card
    }

    function requestScoreDecryption() external onlyProvider whenNotPaused checkDecryptionCooldown {
        if (batchOpen) revert InvalidBatchState(); // Batch must be closed
        if (numPlayersInCurrentBatch != 4) revert InvalidNumberOfPlayers();

        euint32[4] memory playerScores;
        for (uint i = 0; i < 4; i++) {
            playerScores[i] = encryptedScore[currentBatchId][playersInBatch[currentBatchId][i]];
        }
        bytes32[] memory cts = new bytes32[](4);
        for (uint i = 0; i < 4; i++) {
            cts[i] = FHE.toBytes32(playerScores[i]);
        }

        bytes32 stateHash = _hashCiphertexts(cts);
        uint256 requestId = FHE.requestDecryption(cts, this.myCallback.selector);
        decryptionContexts[requestId] = DecryptionContext({ batchId: currentBatchId, stateHash: stateHash, processed: false });
        lastDecryptionRequestTime[msg.sender] = block.timestamp;
        emit DecryptionRequested(requestId, currentBatchId);
    }

    function myCallback(uint256 requestId, bytes memory cleartexts, bytes memory proof) external {
        if (decryptionContexts[requestId].processed) revert ReplayAttempt();
        // Security: Replay protection prevents processing the same decryption request multiple times.

        DecryptionContext memory ctx = decryptionContexts[requestId];
        euint32[4] memory playerScores;
        for (uint i = 0; i < 4; i++) {
            playerScores[i] = encryptedScore[ctx.batchId][playersInBatch[ctx.batchId][i]];
        }
        bytes32[] memory currentCts = new bytes32[](4);
        for (uint i = 0; i < 4; i++) {
            currentCts[i] = FHE.toBytes32(playerScores[i]);
        }
        bytes32 currentHash = _hashCiphertexts(currentCts);
        // Security: State hash verification ensures the ciphertexts that were decrypted match the current state of the contract,
        // preventing scenarios where the state changed after the decryption request was made.
        if (currentHash != ctx.stateHash) revert StateMismatch();

        FHE.checkSignatures(requestId, cleartexts, proof);

        uint256[4] memory scores;
        for (uint i = 0; i < 4; i++) {
            scores[i] = abi.decode(cleartexts, (uint32));
            cleartexts = cleartexts[32:]; // Advance pointer
        }
        decryptionContexts[requestId].processed = true;
        emit DecryptionCompleted(requestId, ctx.batchId, scores);
    }

    function _hashCiphertexts(bytes32[] memory cts) internal pure returns (bytes32) {
        return keccak256(abi.encode(cts, address(this)));
    }

    function _initIfNeeded(euint32 e) internal view {
        if (!FHE.isInitialized(e)) revert("FHE instance not initialized");
    }
}