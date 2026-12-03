// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

/// @title GreenLedger
/// @notice Fingerprints (SHA-256 hashes) of the blocks of GreenConsensus' simulated allocation ledger, recorded
///         with the time the chain first saw them. Only the hash goes on chain, never household data.
/// @dev The simulated blocks do not become blocks of this chain, and this contract cannot tell whether the
///      data behind a hash is true. It only shows that the hash existed at `anchoredAt` and who may add hashes.
contract GreenLedger {
    /// @notice May replace the writer. Never needs to sign anything else.
    address public immutable owner;
    /// @notice The only account that may record hashes.
    address public writer;
    /// @notice Number of distinct hashes recorded.
    uint256 public count;
    /// @notice Block timestamp at which a hash was first recorded; 0 = never.
    mapping(bytes32 => uint64) public anchoredAt;

    event Anchored(bytes32 indexed blockHash, uint64 height, uint64 time);
    event WriterChanged(address indexed writer);

    error NotOwner();
    error NotWriter();
    error LengthMismatch();

    constructor(address owner_, address writer_) {
        owner = owner_;
        writer = writer_;
        emit WriterChanged(writer_);
    }

    function setWriter(address writer_) external {
        if (msg.sender != owner) revert NotOwner();
        writer = writer_;
        emit WriterChanged(writer_);
    }

    /// @notice Records a batch of ledger block hashes. Hashes already recorded (and the zero hash) are skipped,
    ///         so the first recording time can never be overwritten.
    /// @param heights Height of each block in the simulated ledger; only echoed in the event.
    function anchor(bytes32[] calldata hashes, uint64[] calldata heights) external {
        if (msg.sender != writer) revert NotWriter();
        if (hashes.length != heights.length) revert LengthMismatch();
        uint64 time = uint64(block.timestamp);
        uint256 added;
        for (uint256 i; i < hashes.length; ++i) {
            bytes32 h = hashes[i];
            if (h == bytes32(0) || anchoredAt[h] != 0) continue;
            anchoredAt[h] = time;
            ++added;
            emit Anchored(h, heights[i], time);
        }
        count += added;
    }

    /// @notice `anchoredAt` for many hashes in one call.
    function anchoredAtMany(bytes32[] calldata hashes) external view returns (uint64[] memory times) {
        times = new uint64[](hashes.length);
        for (uint256 i; i < hashes.length; ++i) {
            times[i] = anchoredAt[hashes[i]];
        }
    }
}
