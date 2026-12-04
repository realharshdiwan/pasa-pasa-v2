// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";

/**
 * @title PasaEscrow
 * @notice Non-custodial, sponsor-funded USDC prize escrow for free-entry Pasa tournaments on Base.
 *         Players never deposit or wager funds. Winners self-claim directly using an EIP-712
 *         attestation signed by the authoritative Pasa oracle.
 */
contract PasaEscrow is EIP712, ReentrancyGuard, Ownable2Step {
    using SafeERC20 for IERC20;

    bytes32 public constant SETTLE_TYPEHASH =
        keccak256("SettleCup(bytes32 cupId,address[] winners,bytes32 finalTranscriptHash)");

    uint16 public constant BPS_DENOMINATOR = 10_000;
    uint16 public constant MAX_PLATFORM_FEE_BPS = 2_000;

    IERC20 public immutable usdc;
    address public oracleSigner;
    address public platformTreasury;
    uint16 public platformFeeBps = 1_000; // Default 10% for community-sponsored cups

    struct Cup {
        address sponsor;
        uint256 totalPrize;
        uint256 expiryTimestamp;
        uint16 appliedFeeBps;
        bool feePaid;
        bool hasAnyClaim;
        bool refunded;
        bytes32 finalTranscriptHash;
        uint16[] payoutBps;
    }

    mapping(bytes32 => Cup) private cups;
    mapping(bytes32 => mapping(uint256 => bool)) public slotClaimed;

    event CupCreated(
        bytes32 indexed cupId,
        address indexed sponsor,
        uint256 totalPrize,
        uint256 expiryTimestamp,
        uint16 appliedFeeBps,
        uint16[] payoutBps
    );

    event PrizeClaimed(
        bytes32 indexed cupId,
        uint256 indexed slotIndex,
        address indexed winner,
        uint256 amount,
        bytes32 finalTranscriptHash
    );

    event CupRefunded(bytes32 indexed cupId, address indexed sponsor, uint256 amount);
    event OracleSignerUpdated(address indexed oldOracle, address indexed newOracle);
    event PlatformTreasuryUpdated(address indexed oldTreasury, address indexed newTreasury);
    event PlatformFeeBpsUpdated(uint16 oldFeeBps, uint16 newFeeBps);

    error ZeroAddress();
    error InvalidFeeBps();
    error InvalidCupId();
    error CupAlreadyExists();
    error CupNotFound();
    error InvalidPrizeAmount();
    error InvalidExpiry();
    error InvalidPayoutSplits();
    error CupAlreadyRefunded();
    error AlreadyClaimedSlot();
    error InvalidWinnersArray();
    error InvalidTranscriptHash();
    error InvalidOracleSignature();
    error NotSponsor();
    error CupNotExpired();
    error ClaimsAlreadyStarted();

    constructor(
        address usdcToken,
        address initialOracleSigner,
        address initialTreasury,
        address initialOwner
    ) EIP712("PasaEscrow", "1") Ownable(initialOwner) {
        if (
            usdcToken == address(0) ||
            initialOracleSigner == address(0) ||
            initialTreasury == address(0) ||
            initialOwner == address(0)
        ) {
            revert ZeroAddress();
        }
        usdc = IERC20(usdcToken);
        oracleSigner = initialOracleSigner;
        platformTreasury = initialTreasury;
    }

    function getCup(bytes32 cupId)
        external
        view
        returns (
            address sponsor,
            uint256 totalPrize,
            uint256 expiryTimestamp,
            uint16 appliedFeeBps,
            bool feePaid,
            bool hasAnyClaim,
            bool refunded,
            bytes32 finalTranscriptHash,
            uint16[] memory payoutBps
        )
    {
        Cup storage cup = cups[cupId];
        return (
            cup.sponsor,
            cup.totalPrize,
            cup.expiryTimestamp,
            cup.appliedFeeBps,
            cup.feePaid,
            cup.hasAnyClaim,
            cup.refunded,
            cup.finalTranscriptHash,
            cup.payoutBps
        );
    }

    /**
     * @notice Creates and locks a sponsor-funded USDC cup.
     */
    function createCup(
        bytes32 cupId,
        uint256 totalPrize,
        uint256 expiryTimestamp,
        uint16[] calldata payoutBps,
        bool isPlatformSponsored
    ) external nonReentrant {
        if (cupId == bytes32(0)) revert InvalidCupId();
        if (cups[cupId].sponsor != address(0)) revert CupAlreadyExists();
        if (totalPrize == 0) revert InvalidPrizeAmount();
        if (expiryTimestamp <= block.timestamp) revert InvalidExpiry();
        if (payoutBps.length == 0 || payoutBps.length > 8) revert InvalidPayoutSplits();

        uint256 totalBps = 0;
        for (uint256 i = 0; i < payoutBps.length; i++) {
            if (payoutBps[i] == 0) revert InvalidPayoutSplits();
            totalBps += payoutBps[i];
        }
        if (totalBps != BPS_DENOMINATOR) revert InvalidPayoutSplits();

        uint16 appliedFee = isPlatformSponsored ? 0 : platformFeeBps;

        Cup storage cup = cups[cupId];
        cup.sponsor = msg.sender;
        cup.totalPrize = totalPrize;
        cup.expiryTimestamp = expiryTimestamp;
        cup.appliedFeeBps = appliedFee;
        cup.payoutBps = payoutBps;

        usdc.safeTransferFrom(msg.sender, address(this), totalPrize);

        emit CupCreated(cupId, msg.sender, totalPrize, expiryTimestamp, appliedFee, payoutBps);
    }

    /**
     * @notice Direct winner self-claim using backend EIP-712 attestation.
     *         Deducts platform fee once on the first claim and ensures zero trapped dust
     *         by giving any remainder to the final payout slot regardless of claim order.
     */
    function claimPrize(
        bytes32 cupId,
        uint256 slotIndex,
        address[] calldata winners,
        bytes32 finalTranscriptHash,
        bytes calldata oracleSignature
    ) external nonReentrant {
        Cup storage cup = cups[cupId];
        if (cup.sponsor == address(0)) revert CupNotFound();
        if (cup.refunded) revert CupAlreadyRefunded();
        if (finalTranscriptHash == bytes32(0)) revert InvalidTranscriptHash();
        if (winners.length != cup.payoutBps.length || slotIndex >= winners.length) {
            revert InvalidWinnersArray();
        }
        if (slotClaimed[cupId][slotIndex]) revert AlreadyClaimedSlot();

        for (uint256 i = 0; i < winners.length; i++) {
            if (winners[i] == address(0)) revert InvalidWinnersArray();
        }

        if (
            cup.finalTranscriptHash != bytes32(0) &&
            cup.finalTranscriptHash != finalTranscriptHash
        ) {
            revert InvalidTranscriptHash();
        }

        bytes32 winnersHash = keccak256(abi.encodePacked(winners));
        bytes32 structHash = keccak256(
            abi.encode(SETTLE_TYPEHASH, cupId, winnersHash, finalTranscriptHash)
        );
        bytes32 digest = _hashTypedDataV4(structHash);
        address recovered = ECDSA.recover(digest, oracleSignature);
        if (recovered != oracleSigner) revert InvalidOracleSignature();

        slotClaimed[cupId][slotIndex] = true;
        cup.hasAnyClaim = true;
        if (cup.finalTranscriptHash == bytes32(0)) {
            cup.finalTranscriptHash = finalTranscriptHash;
        }

        uint256 feeAmount = (cup.totalPrize * cup.appliedFeeBps) / BPS_DENOMINATOR;
        if (!cup.feePaid) {
            cup.feePaid = true;
            if (feeAmount > 0) {
                usdc.safeTransfer(platformTreasury, feeAmount);
            }
        }

        uint256 payout = _computeSlotPayout(cup.totalPrize - feeAmount, cup.payoutBps, slotIndex);
        address recipient = winners[slotIndex];
        usdc.safeTransfer(recipient, payout);

        emit PrizeClaimed(cupId, slotIndex, recipient, payout, finalTranscriptHash);
    }

    /**
     * @notice Allows sponsor to reclaim 100% of locked USDC after expiry if zero claims occurred.
     */
    function refundSponsor(bytes32 cupId) external nonReentrant {
        Cup storage cup = cups[cupId];
        if (cup.sponsor == address(0)) revert CupNotFound();
        if (msg.sender != cup.sponsor) revert NotSponsor();
        if (cup.refunded) revert CupAlreadyRefunded();
        if (cup.hasAnyClaim) revert ClaimsAlreadyStarted();
        if (block.timestamp < cup.expiryTimestamp) revert CupNotExpired();

        cup.refunded = true;
        uint256 amount = cup.totalPrize;
        usdc.safeTransfer(cup.sponsor, amount);

        emit CupRefunded(cupId, cup.sponsor, amount);
    }

    function setOracleSigner(address newOracle) external onlyOwner {
        if (newOracle == address(0)) revert ZeroAddress();
        address old = oracleSigner;
        oracleSigner = newOracle;
        emit OracleSignerUpdated(old, newOracle);
    }

    function setPlatformTreasury(address newTreasury) external onlyOwner {
        if (newTreasury == address(0)) revert ZeroAddress();
        address old = platformTreasury;
        platformTreasury = newTreasury;
        emit PlatformTreasuryUpdated(old, newTreasury);
    }

    function setPlatformFeeBps(uint16 newFeeBps) external onlyOwner {
        if (newFeeBps > MAX_PLATFORM_FEE_BPS) revert InvalidFeeBps();
        uint16 old = platformFeeBps;
        platformFeeBps = newFeeBps;
        emit PlatformFeeBpsUpdated(old, newFeeBps);
    }

    function _computeSlotPayout(
        uint256 netPrize,
        uint16[] storage payoutBps,
        uint256 slotIndex
    ) internal view returns (uint256) {
        uint256 lastIndex = payoutBps.length - 1;
        if (slotIndex < lastIndex) {
            return (netPrize * payoutBps[slotIndex]) / BPS_DENOMINATOR;
        }
        uint256 allocatedBeforeLast = 0;
        for (uint256 i = 0; i < lastIndex; i++) {
            allocatedBeforeLast += (netPrize * payoutBps[i]) / BPS_DENOMINATOR;
        }
        return netPrize - allocatedBeforeLast;
    }
}
