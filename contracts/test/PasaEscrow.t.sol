// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {PasaEscrow} from "../src/PasaEscrow.sol";

contract MockUSDC is ERC20 {
    constructor() ERC20("USD Coin", "USDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract PasaEscrowTest is Test {
    MockUSDC internal usdc;
    PasaEscrow internal escrow;

    uint256 internal oraclePk = 0xA11CE;
    address internal oracle;
    address internal treasury = makeAddr("treasury");
    address internal owner = makeAddr("owner");
    address internal sponsor = makeAddr("sponsor");

    address internal w0 = makeAddr("winner0");
    address internal w1 = makeAddr("winner1");
    address internal w2 = makeAddr("winner2");
    address internal w3 = makeAddr("winner3");

    function setUp() public {
        oracle = vm.addr(oraclePk);
        usdc = new MockUSDC();
        escrow = new PasaEscrow(address(usdc), oracle, treasury, owner);

        usdc.mint(sponsor, 10_000_000_000);
        vm.prank(sponsor);
        usdc.approve(address(escrow), type(uint256).max);
    }

    function _signSettle(
        bytes32 cupId,
        address[] memory winners,
        bytes32 finalTranscriptHash,
        uint256 signerPk
    ) internal view returns (bytes memory) {
        bytes32 domainSeparator = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("PasaEscrow"),
                keccak256("1"),
                block.chainid,
                address(escrow)
            )
        );
        bytes32 winnersHash = keccak256(abi.encodePacked(winners));
        bytes32 structHash = keccak256(
            abi.encode(escrow.SETTLE_TYPEHASH(), cupId, winnersHash, finalTranscriptHash)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerPk, digest);
        return abi.encodePacked(r, s, v);
    }

    function test_PlatformSponsored2v2SplitZeroFee() public {
        bytes32 cupId = keccak256("sabha-weekly-2v2-1");
        uint256 prize = 100_000_000;
        uint16[] memory splits = new uint16[](2);
        splits[0] = 5_000;
        splits[1] = 5_000;

        vm.prank(sponsor);
        escrow.createCup(cupId, prize, block.timestamp + 7 days, splits, true);

        address[] memory winners = new address[](2);
        winners[0] = w0;
        winners[1] = w1;
        bytes32 txHash = keccak256("final-match-moves-2v2");
        bytes memory sig = _signSettle(cupId, winners, txHash, oraclePk);

        vm.prank(w0);
        escrow.claimPrize(cupId, 0, winners, txHash, sig);
        vm.prank(w1);
        escrow.claimPrize(cupId, 1, winners, txHash, sig);

        assertEq(usdc.balanceOf(w0), 50_000_000);
        assertEq(usdc.balanceOf(w1), 50_000_000);
        assertEq(usdc.balanceOf(treasury), 0);
        assertEq(usdc.balanceOf(address(escrow)), 0);
    }

    function test_Community4WayOddAmountZeroDustRegardlessOfClaimOrder() public {
        bytes32 cupId = keccak256("community-cup-odd-1");
        uint256 prize = 123_456_789;
        uint16[] memory splits = new uint16[](4);
        splits[0] = 5_000;
        splits[1] = 3_000;
        splits[2] = 1_000;
        splits[3] = 1_000;

        vm.prank(sponsor);
        escrow.createCup(cupId, prize, block.timestamp + 7 days, splits, false);

        address[] memory winners = new address[](4);
        winners[0] = w0;
        winners[1] = w1;
        winners[2] = w2;
        winners[3] = w3;
        bytes32 txHash = keccak256("final-match-moves-ffa");
        bytes memory sig = _signSettle(cupId, winners, txHash, oraclePk);

        vm.prank(w2);
        escrow.claimPrize(cupId, 2, winners, txHash, sig);
        uint256 expectedFee = (prize * 1_000) / 10_000;
        assertEq(usdc.balanceOf(treasury), expectedFee);

        vm.prank(w3);
        escrow.claimPrize(cupId, 3, winners, txHash, sig);
        assertEq(usdc.balanceOf(treasury), expectedFee);

        vm.prank(w0);
        escrow.claimPrize(cupId, 0, winners, txHash, sig);
        vm.prank(w1);
        escrow.claimPrize(cupId, 1, winners, txHash, sig);

        uint256 net = prize - expectedFee;
        uint256 s0 = (net * 5_000) / 10_000;
        uint256 s1 = (net * 3_000) / 10_000;
        uint256 s2 = (net * 1_000) / 10_000;
        uint256 s3 = net - (s0 + s1 + s2);

        assertEq(usdc.balanceOf(w0), s0);
        assertEq(usdc.balanceOf(w1), s1);
        assertEq(usdc.balanceOf(w2), s2);
        assertEq(usdc.balanceOf(w3), s3);
        assertEq(usdc.balanceOf(address(escrow)), 0);
    }

    function test_RevertDoubleClaimAndInvalidSignature() public {
        bytes32 cupId = keccak256("security-cup-1");
        uint16[] memory splits = new uint16[](2);
        splits[0] = 6_000;
        splits[1] = 4_000;

        vm.prank(sponsor);
        escrow.createCup(cupId, 50_000_000, block.timestamp + 3 days, splits, false);

        address[] memory winners = new address[](2);
        winners[0] = w0;
        winners[1] = w1;
        bytes32 txHash = keccak256("final-moves");

        bytes memory badSig = _signSettle(cupId, winners, txHash, 0xBAD);
        vm.prank(w0);
        vm.expectRevert(PasaEscrow.InvalidOracleSignature.selector);
        escrow.claimPrize(cupId, 0, winners, txHash, badSig);

        bytes memory goodSig = _signSettle(cupId, winners, txHash, oraclePk);
        address[] memory tamperedWinners = new address[](2);
        tamperedWinners[0] = makeAddr("attacker");
        tamperedWinners[1] = w1;
        vm.expectRevert(PasaEscrow.InvalidOracleSignature.selector);
        escrow.claimPrize(cupId, 0, tamperedWinners, txHash, goodSig);

        vm.prank(w0);
        escrow.claimPrize(cupId, 0, winners, txHash, goodSig);
        vm.prank(w0);
        vm.expectRevert(PasaEscrow.AlreadyClaimedSlot.selector);
        escrow.claimPrize(cupId, 0, winners, txHash, goodSig);
    }

    function test_PartialClaimBlocksRefundWhileRemainingWinnerClaimsPostExpiry() public {
        bytes32 cupId = keccak256("partial-claim-cup");
        uint16[] memory splits = new uint16[](2);
        splits[0] = 5_000;
        splits[1] = 5_000;
        uint256 expiry = block.timestamp + 2 days;

        vm.prank(sponsor);
        escrow.createCup(cupId, 20_000_000, expiry, splits, true);

        address[] memory winners = new address[](2);
        winners[0] = w0;
        winners[1] = w1;
        bytes32 txHash = keccak256("partial-transcript");
        bytes memory sig = _signSettle(cupId, winners, txHash, oraclePk);

        vm.prank(w0);
        escrow.claimPrize(cupId, 0, winners, txHash, sig);

        vm.warp(expiry + 1);

        vm.prank(sponsor);
        vm.expectRevert(PasaEscrow.ClaimsAlreadyStarted.selector);
        escrow.refundSponsor(cupId);

        vm.prank(w1);
        escrow.claimPrize(cupId, 1, winners, txHash, sig);
        assertEq(usdc.balanceOf(w1), 10_000_000);
        assertEq(usdc.balanceOf(address(escrow)), 0);
    }

    function test_FullRefundAfterExpiryWhenZeroClaims() public {
        bytes32 cupId = keccak256("unclaimed-expired-cup");
        uint16[] memory splits = new uint16[](2);
        splits[0] = 5_000;
        splits[1] = 5_000;
        uint256 expiry = block.timestamp + 1 days;

        uint256 beforeSponsor = usdc.balanceOf(sponsor);

        vm.prank(sponsor);
        escrow.createCup(cupId, 40_000_000, expiry, splits, false);
        assertEq(usdc.balanceOf(sponsor), beforeSponsor - 40_000_000);

        vm.prank(sponsor);
        vm.expectRevert(PasaEscrow.CupNotExpired.selector);
        escrow.refundSponsor(cupId);

        vm.warp(expiry);
        vm.prank(sponsor);
        escrow.refundSponsor(cupId);
        assertEq(usdc.balanceOf(sponsor), beforeSponsor);
        assertEq(usdc.balanceOf(treasury), 0);
        assertEq(usdc.balanceOf(address(escrow)), 0);
    }

    function test_ViemEip712CrossCompatibility() public {
        address viemOracle = 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266;
        address deterministicEscrow = 0x5FbDB2315678afecb367f032d93F642f64180aa3;

        vm.chainId(31337);
        deployCodeTo(
            "PasaEscrow.sol:PasaEscrow",
            abi.encode(address(usdc), viemOracle, treasury, owner),
            deterministicEscrow
        );
        PasaEscrow fixedEscrow = PasaEscrow(deterministicEscrow);

        vm.prank(sponsor);
        usdc.approve(deterministicEscrow, type(uint256).max);

        bytes32 cupId = bytes32(uint256(0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa));
        uint16[] memory splits = new uint16[](2);
        splits[0] = 5_000;
        splits[1] = 5_000;

        vm.prank(sponsor);
        fixedEscrow.createCup(cupId, 10_000_000, block.timestamp + 1 days, splits, true);

        address[] memory winners = new address[](2);
        winners[0] = 0x1111111111111111111111111111111111111111;
        winners[1] = 0x2222222222222222222222222222222222222222;
        bytes32 txHash = bytes32(uint256(0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb));

        bytes memory viemSig =
            hex"79b7caad626a739be824bec5aeabfa46f3dc458965d8c73bf79f8e2fb8ddd56208c593f63d63226f39df668c415ce2fad3e558c670d208b7a49ec897c7fc2f8b1b";

        fixedEscrow.claimPrize(cupId, 0, winners, txHash, viemSig);
        assertEq(usdc.balanceOf(winners[0]), 5_000_000);
    }
}
