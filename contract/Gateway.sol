// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Counters.sol";

/**
 * @title GatewayERC1155 V2
 * @dev Full commercial version with a built-in marketplace.
 * Manages API credentials as ERC1155 tokens and allows buying/selling them.
 */
contract GatewayERC1155_V2 is ERC1155, Ownable {
    using Counters for Counters.Counter;

    // --- State Variables ---
    Counters.Counter private _tokenIdCounter;

    mapping(uint256 => address ) public tokenProvider;
    mapping(uint256 => string) private _tokenURIs;
    address public gatewayNodeAddress;

    // --- Marketplace State ---
    struct Listing {
        uint256 tokenId;
        string name;            // 新增：套餐名称，如 "DeepSeek Coder V2 Lite"
        string description;
        uint256 pricePerUnit;    // Price in wei (1 MON = 1e18 wei)
        uint256 amountPerUnit;   // e.g., 1000 calls per unit
        address seller;
        address treasury;        // Address to receive the payment
        bool isListed;
    }

    mapping(uint256 => Listing) public listings;
    // 新增：一个数组来存储所有上架商品的 tokenId
    uint256[] public listedTokenIds;

    // --- Events ---
    event PackCreated(uint256 indexed tokenId, address indexed provider, uint256 initialSupply, string uri);
    event CallConsumed(uint256 indexed tokenId, address indexed user, uint256 amount);
    event GatewayNodeAddressUpdated(address indexed newAddress);
    event Listed(uint256 indexed tokenId, uint256 pricePerUnit, uint256 amountPerUnit, address seller);
    event Delisted(uint256 indexed tokenId);
    event Purchased(uint256 indexed tokenId, address indexed buyer, uint256 units, uint256 totalCost);

    /**
     * @param initialOwner The deployer of the contract.
     * @param _gatewayNodeAddress The address of the off-chain server.
     */
    constructor(address initialOwner, address _gatewayNodeAddress) ERC1155("") Ownable(initialOwner) {
        gatewayNodeAddress = _gatewayNodeAddress;
    }

    // --- Core Functions (from V1) ---

    function createPack(uint256 _initialSupply, string memory _uri) external returns (uint256) {
        _tokenIdCounter.increment();
        uint256 newItemId = _tokenIdCounter.current();

        tokenProvider[newItemId] = msg.sender;
        _setURI(newItemId, _uri);
        _mint(msg.sender, newItemId, _initialSupply, "");

        emit PackCreated(newItemId, msg.sender, _initialSupply, _uri);
        return newItemId;
    }

    function consume(address _user, uint256 _tokenId, uint256 _amount) external onlyGatewayNode {
        require(balanceOf(_user, _tokenId) >= _amount, "Gateway: Insufficient call credits.");
        _burn(_user, _tokenId, _amount);
        emit CallConsumed(_tokenId, _user, _amount);
    }

    // --- Marketplace Functions ---

    function setListing(
        uint256 _tokenId,
        string calldata _name,
        string calldata _description,
        uint256 _pricePerUnit,
        uint256 _amountPerUnit,
        address _treasury
    ) external {
        require(
            msg.sender == tokenProvider[_tokenId] || msg.sender == listings[_tokenId].seller,
            "Gateway: Not the provider or seller."
        );
        require(_amountPerUnit > 0, "Gateway: Amount per unit must be > 0");
        require(balanceOf(msg.sender, _tokenId) > 0, "Gateway: You must own tokens to list them.");
        
        if (!listings[_tokenId].isListed){
            listedTokenIds.push(_tokenId);
        }

        listings[_tokenId] = Listing({
            tokenId: _tokenId,
            name: _name,
            description: _description,
            pricePerUnit: _pricePerUnit,
            amountPerUnit: _amountPerUnit,
            seller: msg.sender,
            treasury: _treasury,
            isListed: true
        });

        emit Listed(_tokenId, _pricePerUnit, _amountPerUnit, msg.sender);
    }
    
    /**
     * @dev 新增：获取所有上架商品的 tokenId 列表
     */
    function getAllListedTokenIds() external view returns (uint256[] memory) {
        return listedTokenIds;
    }
    
    function delist(uint256 _tokenId) external {
        require(msg.sender == listings[_tokenId].seller, "Gateway: Only the seller can delist.");
        delete listings[_tokenId];
        emit Delisted(_tokenId);
    }

    function buyPack(uint256 _tokenId, uint256 _units) external payable {
        Listing storage listing = listings[_tokenId];
        require(listing.pricePerUnit > 0, "Gateway: Item not listed for sale.");
        
        uint256 totalCost = listing.pricePerUnit * _units;
        require(msg.value == totalCost, "Gateway: Incorrect payment amount.");

        uint256 totalAmountToTransfer = listing.amountPerUnit * _units;
        require(
            balanceOf(listing.seller, _tokenId) >= totalAmountToTransfer,
            "Gateway: Seller has insufficient stock."
        );

        IERC1155(address(this)).safeTransferFrom(listing.seller, msg.sender, _tokenId, totalAmountToTransfer, "");

        (bool success, ) = payable(listing.treasury).call{value: totalCost}("");
        require(success, "Gateway: Payment transfer failed.");

        emit Purchased(_tokenId, msg.sender, _units, totalCost);
    }

    // --- View & Helper Functions ---

    function uri(uint256 _tokenId) public view override returns (string memory) {
        require(_exists(_tokenId), "Gateway: URI query for nonexistent token.");
        return _tokenURIs[_tokenId];
    }

    function setGatewayNodeAddress(address _newAddress) external onlyOwner {
        gatewayNodeAddress = _newAddress;
        emit GatewayNodeAddressUpdated(_newAddress);
    }

    function _setURI(uint256 _tokenId, string memory _uri) internal {
        _tokenURIs[_tokenId] = _uri;
    }

    function _exists(uint256 _tokenId) internal view returns (bool) {
        return _tokenIdCounter.current() >= _tokenId && _tokenId > 0;
    }

    modifier onlyGatewayNode() {
        require(msg.sender == gatewayNodeAddress, "Gateway: Caller is not the authorized gateway node.");
        _;
    }
}