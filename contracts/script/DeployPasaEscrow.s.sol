// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {PasaEscrow} from "../src/PasaEscrow.sol";

contract DeployPasaEscrow is Script {
    address constant BASE_MAINNET_USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address constant BASE_SEPOLIA_USDC = 0x036CbD53842c5426634e7929541eC2318f3dCF7e;

    function run() external returns (PasaEscrow escrow) {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address oracleSigner = vm.envAddress("ORACLE_SIGNER_ADDRESS");
        address treasury = vm.envAddress("PLATFORM_TREASURY_ADDRESS");
        address owner = vm.envOr("ESCROW_OWNER_ADDRESS", vm.addr(deployerKey));

        address defaultUsdc = block.chainid == 8453 ? BASE_MAINNET_USDC : BASE_SEPOLIA_USDC;
        address usdcAddress = vm.envOr("USDC_ADDRESS", defaultUsdc);

        vm.startBroadcast(deployerKey);
        escrow = new PasaEscrow(usdcAddress, oracleSigner, treasury, owner);
        vm.stopBroadcast();

        console2.log("PasaEscrow deployed at:", address(escrow));
        console2.log("Chain ID:", block.chainid);
        console2.log("USDC:", usdcAddress);
        console2.log("Oracle Signer:", oracleSigner);
        console2.log("Platform Treasury:", treasury);
        console2.log("Owner:", owner);
    }
}
