package com.crosswordie.app.ui.game.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ChevronLeft
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.LockOpen
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import androidx.compose.ui.unit.sp
import com.crosswordie.app.domain.model.Direction
import com.crosswordie.app.domain.model.EvaluatedTile
import com.crosswordie.app.domain.model.LetterState
import com.crosswordie.app.domain.model.SlotStatus
import com.crosswordie.app.domain.model.WordSlot
import com.crosswordie.app.ui.theme.CellCursorBorder
import com.crosswordie.app.ui.theme.SlateSurface
import com.crosswordie.app.ui.theme.SlateSurfaceElevated
import com.crosswordie.app.ui.theme.SlotActiveBorder
import com.crosswordie.app.ui.theme.SlotActiveFill
import com.crosswordie.app.ui.theme.TextMuted
import com.crosswordie.app.ui.theme.TextPrimary
import com.crosswordie.app.ui.theme.TextSecondary
import com.crosswordie.app.ui.theme.WordleGray
import com.crosswordie.app.ui.theme.WordleGreen
import com.crosswordie.app.ui.theme.WordleGreenGlow
import com.crosswordie.app.ui.theme.WordleGreenLocked
import com.crosswordie.app.ui.theme.WordleRevealedAmber
import com.crosswordie.app.ui.theme.WordleYellow
import kotlinx.coroutines.delay

@Composable
fun WordGuessPanel(
    activeSlot: WordSlot,
    locksGreenHints: Boolean,
    hintsRemaining: Int,
    currentInputMap: Map<Int, Char>,
    cursorIndex: Int,
    bannerMessage: String?,
    invalidGuessShakeTrigger: Int,
    lastRevealedRowIndex: Int,
    onTileTapped: (Int) -> Unit,
    onPrevSlot: () -> Unit,
    onNextSlot: () -> Unit,
    onThreeWordHintClick: () -> Unit,
    onFreeLetterHintClick: () -> Unit,
    onGiveUpWordClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val shakeOffset = remember { Animatable(0f) }

    LaunchedEffect(invalidGuessShakeTrigger) {
        if (invalidGuessShakeTrigger > 0) {
            shakeOffset.snapTo(0f)
            shakeOffset.animateTo(
                targetValue = 0f,
                animationSpec = keyframes {
                    durationMillis = 360
                    (-14f) at 50
                    14f at 110
                    (-10f) at 170
                    10f at 230
                    (-5f) at 290
                    0f at 360
                }
            )
        }
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        // Active Word Header Bar with Prev / Next Navigation
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .background(SlateSurface)
                .padding(horizontal = 6.dp, vertical = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            IconButton(
                onClick = onPrevSlot,
                modifier = Modifier.size(28.dp)
            ) {
                Icon(
                    imageVector = Icons.Default.ChevronLeft,
                    contentDescription = "Previous Word",
                    tint = TextSecondary
                )
            }

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.weight(1f)
            ) {
                val dirLabel = if (activeSlot.direction == Direction.ACROSS) "ACROSS" else "DOWN"
                val statusText = when {
                    activeSlot.autoSolvedByCascade -> "⚡ CASCADE AUTO-SOLVED (${activeSlot.targetWord})"
                    activeSlot.status == SlotStatus.SOLVED -> "✓ SOLVED: ${activeSlot.targetWord}"
                    activeSlot.status == SlotStatus.REVEALED_FAILED -> "REVEALED: ${activeSlot.targetWord} (0 PTS)"
                    else -> {
                        val hintsCount = activeSlot.lockedIndices.size
                        val hintLabel = if (locksGreenHints) "LOCKED HINT" else "GREEN HINT"
                        val hintSuffix = if (hintsCount > 0) " • $hintsCount $hintLabel${if (hintsCount > 1) "S" else ""}" else ""
                        "${activeSlot.clueNumber} $dirLabel • ${activeSlot.length} LETTERS$hintSuffix"
                    }
                }
                val titleColor = when (activeSlot.status) {
                    SlotStatus.SOLVED -> WordleGreenGlow
                    SlotStatus.REVEALED_FAILED -> WordleRevealedAmber
                    SlotStatus.IN_PROGRESS -> TextPrimary
                }

                Text(
                    text = statusText,
                    color = titleColor,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.ExtraBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )

                if (bannerMessage != null) {
                    Text(
                        text = bannerMessage,
                        color = WordleYellow,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }

            IconButton(
                onClick = onNextSlot,
                modifier = Modifier.size(28.dp)
            ) {
                Icon(
                    imageVector = Icons.Default.ChevronRight,
                    contentDescription = "Next Word",
                    tint = TextSecondary
                )
            }
        }

        // Power-Ups & Word Assist Bar (3-Word Hint | Free Letter | Give Up)
        if (!activeSlot.isCompleted) {
            Spacer(modifier = Modifier.height(4.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
                verticalAlignment = Alignment.CenterVertically
            ) {
                val alreadyHasWordHint = activeSlot.hintCandidateWords.isNotEmpty()
                val canUseHint = hintsRemaining > 0 || alreadyHasWordHint

                // 1. 3-Possible-Words Hint Chip
                AssistActionChip(
                    icon = Icons.Default.Lightbulb,
                    label = if (alreadyHasWordHint) "View 3 Words" else "3-Word Hint ($hintsRemaining)",
                    accentColor = if (canUseHint) WordleYellow else TextMuted,
                    enabled = true,
                    onClick = onThreeWordHintClick,
                    modifier = Modifier.weight(1.18f)
                )

                // 2. Free Letter Unlock Chip
                AssistActionChip(
                    icon = Icons.Default.LockOpen,
                    label = "Free Letter ($hintsRemaining)",
                    accentColor = if (hintsRemaining > 0) WordleGreenGlow else TextMuted,
                    enabled = true,
                    onClick = onFreeLetterHintClick,
                    modifier = Modifier.weight(1.12f)
                )

                // 3. Give Up Word Chip
                AssistActionChip(
                    icon = Icons.Default.Flag,
                    label = "Give Up",
                    accentColor = WordleRevealedAmber,
                    enabled = true,
                    onClick = onGiveUpWordClick,
                    modifier = Modifier.weight(0.82f)
                )
            }
        }

        Spacer(modifier = Modifier.height(4.dp))

        // Dynamic 5-Row x L-Column Wordle Guess Matrix
        BoxWithConstraints(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentAlignment = Alignment.Center
        ) {
            val wordLength = activeSlot.length
            val maxGuesses = WordSlot.MAX_GUESSES
            val rowSpacing = 4.dp
            val colSpacing = 6.dp

            val maxTileHeight = (maxHeight - rowSpacing * (maxGuesses - 1)) / maxGuesses
            val maxTileWidth = (maxWidth - colSpacing * (wordLength - 1)) / wordLength
            val tileSize: Dp = min(min(maxTileHeight, maxTileWidth), 48.dp).coerceAtLeast(24.dp)

            val activeRowIndex = activeSlot.guesses.size
            val discoveredGreens = remember(activeSlot) { activeSlot.discoveredGreenIndices }
            val knownGreens = remember(activeSlot) { activeSlot.knownGreenIndices }

            Column(
                verticalArrangement = Arrangement.spacedBy(rowSpacing),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                for (rowIdx in 0 until maxGuesses) {
                    val isCurrentInputRow = (rowIdx == activeRowIndex && !activeSlot.isCompleted)
                    val rowOffset = if (isCurrentInputRow) shakeOffset.value else 0f

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(colSpacing),
                        modifier = Modifier.graphicsLayer {
                            translationX = rowOffset
                        }
                    ) {
                        val submittedRow = activeSlot.guesses.getOrNull(rowIdx)
                        val shouldFlipAnimate = (rowIdx == lastRevealedRowIndex && submittedRow != null)

                        for (colIdx in 0 until wordLength) {
                            when {
                                submittedRow != null -> {
                                    val tile = submittedRow.tiles[colIdx]
                                    SubmittedGuessTile(
                                        slotId = activeSlot.id,
                                        rowIdx = rowIdx,
                                        colIdx = colIdx,
                                        tile = tile,
                                        showLockBadge = locksGreenHints,
                                        tileSize = tileSize,
                                        animateFlip = shouldFlipAnimate
                                    )
                                }

                                isCurrentInputRow -> {
                                    val lockedHintChar = activeSlot.lockedIndices[colIdx]
                                    val discoveredGreenChar = discoveredGreens[colIdx]
                                    val knownGreenChar = lockedHintChar ?: discoveredGreenChar
                                    val typedChar = currentInputMap[colIdx]
                                    val isHardLocked = locksGreenHints && knownGreenChar != null
                                    val isCursor = (colIdx == cursorIndex && !isHardLocked)

                                    ActiveInputTile(
                                        typedChar = typedChar,
                                        lockedHintChar = lockedHintChar,
                                        discoveredGreenChar = discoveredGreenChar,
                                        locksGreenHints = locksGreenHints,
                                        isCursor = isCursor,
                                        tileSize = tileSize,
                                        onClick = { onTileTapped(colIdx) }
                                    )
                                }

                                else -> {
                                    // Future empty row (or completed word remaining rows):
                                    // Show faint green ghost letters for both intersection hints and already-found Green letters
                                    val ghostLockedChar = if (!activeSlot.isCompleted) {
                                        knownGreens[colIdx]
                                    } else null

                                    FutureGuessTile(
                                        ghostLockedChar = ghostLockedChar,
                                        tileSize = tileSize
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SubmittedGuessTile(
    slotId: String,
    rowIdx: Int,
    colIdx: Int,
    tile: EvaluatedTile,
    showLockBadge: Boolean,
    tileSize: Dp,
    animateFlip: Boolean
) {
    val rotationX = remember(slotId, rowIdx, colIdx) { Animatable(0f) }

    LaunchedEffect(slotId, rowIdx, colIdx, animateFlip) {
        if (animateFlip) {
            rotationX.snapTo(0f)
            delay(colIdx * 75L)
            rotationX.animateTo(
                targetValue = 180f,
                animationSpec = tween(durationMillis = 280, easing = FastOutSlowInEasing)
            )
        } else {
            rotationX.snapTo(180f)
        }
    }

    val isRevealedFace = rotationX.value >= 90f
    val bgColor = if (!isRevealedFace) {
        SlateSurfaceElevated
    } else {
        when (tile.state) {
            LetterState.CORRECT -> WordleGreen
            LetterState.LOCKED_HINT -> if (showLockBadge) WordleGreenLocked else WordleGreen
            LetterState.PRESENT -> WordleYellow
            LetterState.ABSENT -> WordleGray
            LetterState.UNKNOWN -> SlateSurfaceElevated
        }
    }

    val borderColor = if (tile.state == LetterState.LOCKED_HINT && showLockBadge && isRevealedFace) {
        WordleGreenGlow
    } else {
        Color.Transparent
    }

    Box(
        modifier = Modifier
            .size(tileSize)
            .graphicsLayer {
                this.rotationX = if (isRevealedFace) 180f - rotationX.value else rotationX.value
                cameraDistance = 10f * density
            }
            .clip(RoundedCornerShape(7.dp))
            .background(bgColor)
            .border(1.dp, borderColor, RoundedCornerShape(7.dp)),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = tile.char.toString(),
            color = TextPrimary,
            fontSize = (tileSize.value * 0.44f).coerceIn(13f, 20f).sp,
            fontWeight = FontWeight.ExtraBold
        )
        if (tile.state == LetterState.LOCKED_HINT && showLockBadge && isRevealedFace) {
            Icon(
                imageVector = Icons.Default.Lock,
                contentDescription = "Locked Intersection",
                tint = TextPrimary.copy(alpha = 0.8f),
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(2.dp)
                    .size((tileSize.value * 0.22f).coerceIn(8f, 11f).dp)
            )
        }
    }
}

@Composable
private fun ActiveInputTile(
    typedChar: Char?,
    lockedHintChar: Char?,
    discoveredGreenChar: Char?,
    locksGreenHints: Boolean,
    isCursor: Boolean,
    tileSize: Dp,
    onClick: () -> Unit
) {
    val knownGreenChar = lockedHintChar ?: discoveredGreenChar
    val isHardLocked = locksGreenHints && knownGreenChar != null
    val displayChar = if (isHardLocked) knownGreenChar else (typedChar ?: knownGreenChar)
    val isUntypedIntersectionHint = !isHardLocked && typedChar == null && lockedHintChar != null
    val isUntypedDiscoveredGhost = !isHardLocked && typedChar == null && lockedHintChar == null && discoveredGreenChar != null
    val isConfirmedGreenTyped = !isHardLocked && typedChar != null && knownGreenChar != null && typedChar == knownGreenChar
    val isOverriddenGreenHint = !isHardLocked && typedChar != null && knownGreenChar != null && typedChar != knownGreenChar

    val bgColor = when {
        isHardLocked -> WordleGreenLocked.copy(alpha = 0.88f)
        isConfirmedGreenTyped -> WordleGreen.copy(alpha = 0.78f)
        isUntypedIntersectionHint -> WordleGreenLocked.copy(alpha = if (isCursor) 0.58f else 0.48f)
        isUntypedDiscoveredGhost -> WordleGreenLocked.copy(alpha = if (isCursor) 0.36f else 0.24f)
        isCursor -> SlotActiveFill
        displayChar != null -> SlateSurfaceElevated
        else -> SlateSurface
    }

    val borderColor = when {
        isHardLocked -> WordleGreenGlow
        isCursor -> CellCursorBorder
        isConfirmedGreenTyped || isUntypedIntersectionHint -> WordleGreenGlow.copy(alpha = 0.85f)
        isUntypedDiscoveredGhost -> WordleGreen.copy(alpha = 0.6f)
        displayChar != null -> SlotActiveBorder
        else -> SlateSurfaceElevated
    }

    val borderWidth = when {
        isCursor || isHardLocked -> 2.dp
        isUntypedIntersectionHint || isConfirmedGreenTyped -> 1.5.dp
        isUntypedDiscoveredGhost -> 1.3.dp
        else -> 1.2.dp
    }

    val letterColor = when {
        isUntypedDiscoveredGhost -> WordleGreenGlow.copy(alpha = 0.78f)
        isUntypedIntersectionHint -> TextPrimary.copy(alpha = 0.92f)
        else -> TextPrimary
    }

    Box(
        modifier = Modifier
            .size(tileSize)
            .clip(RoundedCornerShape(7.dp))
            .background(bgColor)
            .border(borderWidth, borderColor, RoundedCornerShape(7.dp))
            .clickable(enabled = !isHardLocked, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        if (displayChar != null) {
            Text(
                text = displayChar.toString(),
                color = letterColor,
                fontSize = (tileSize.value * 0.44f).coerceIn(13f, 20f).sp,
                fontWeight = FontWeight.ExtraBold
            )
        }
        if (isHardLocked) {
            Icon(
                imageVector = Icons.Default.Lock,
                contentDescription = "Locked Green Letter",
                tint = TextPrimary.copy(alpha = 0.9f),
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(2.dp)
                    .size((tileSize.value * 0.22f).coerceIn(8f, 11f).dp)
            )
        } else if (isOverriddenGreenHint) {
            Text(
                text = knownGreenChar.toString(),
                color = WordleGreenGlow,
                fontSize = (tileSize.value * 0.22f).coerceIn(8f, 10f).sp,
                fontWeight = FontWeight.ExtraBold,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(end = 3.dp, top = 1.dp)
            )
        }
    }
}

@Composable
private fun FutureGuessTile(
    ghostLockedChar: Char?,
    tileSize: Dp
) {
    val hasGhost = ghostLockedChar != null
    val bgColor = if (hasGhost) {
        WordleGreenLocked.copy(alpha = 0.22f)
    } else {
        SlateSurface.copy(alpha = 0.55f)
    }
    val borderColor = if (hasGhost) {
        WordleGreen.copy(alpha = 0.45f)
    } else {
        SlateSurfaceElevated.copy(alpha = 0.7f)
    }

    Box(
        modifier = Modifier
            .size(tileSize)
            .clip(RoundedCornerShape(7.dp))
            .background(bgColor)
            .border(1.dp, borderColor, RoundedCornerShape(7.dp)),
        contentAlignment = Alignment.Center
    ) {
        if (ghostLockedChar != null) {
            Text(
                text = ghostLockedChar.toString(),
                color = WordleGreenGlow.copy(alpha = 0.55f),
                fontSize = (tileSize.value * 0.38f).coerceIn(11f, 17f).sp,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

@Composable
private fun AssistActionChip(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    accentColor: Color,
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(8.dp))
            .background(SlateSurface)
            .border(1.dp, accentColor.copy(alpha = 0.5f), RoundedCornerShape(8.dp))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 6.dp, vertical = 5.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = accentColor,
            modifier = Modifier.size(13.dp)
        )
        Spacer(modifier = Modifier.width(4.dp))
        Text(
            text = label,
            color = accentColor,
            fontSize = 10.sp,
            fontWeight = FontWeight.ExtraBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}
