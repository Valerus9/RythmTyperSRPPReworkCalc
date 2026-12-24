let ingamehotfix = {
    name: "In game hotfix",
    creator: "Valerus9",
    pp: {
        calculate(scoreData) {
            const acc = scoreData.accuracy / 100;
            let result = ingamehotfix.innerCalculate(scoreData).difficultyDensity; 
            result = result / 560;
            result = Math.pow(result, 1.02);       
            const judgmentSum = scoreData.judgmentCounts.perfect + scoreData.judgmentCounts.good + scoreData.judgmentCounts.ok + scoreData.judgmentCounts.miss
            if (judgmentSum > 0)
            {
                let misspenalty = 0
                for (let i = 0; i < scoreData.judgmentCounts.miss; ++i) {
                    misspenalty += 1 / (64 * (i + 0.1)) + 0.001
                }
                let maxmisspenalty = 0
                for (let i = 0; i < judgmentSum; ++i) {
                    maxmisspenalty += 1 / (64 * (i + 0.1)) + 0.001
                }
                misspenalty = 1 - misspenalty / maxmisspenalty;
                let objectCountMissNerf = 30 / (judgmentSum + 1 / 0.02) + 0.13
                //console.log(Math.round(result*100)/100)
                return result * Math.pow(acc, 5) * Math.pow(misspenalty, objectCountMissNerf);
            }
            
            return result * Math.pow(acc, 5);
        }
    },
    sr: {
        calculate(scoreData) {
            let result = ingamehotfix.innerCalculate(scoreData).difficultyDensity;
            //if (result > 5) {
            //    result = 5 * Math.pow(result / 5, 0.4);
            //}
            return result / 13514;
        }
    },
    buildup: {
        calculate(scoreData) {
            result = ingamehotfix.innerCalculate(scoreData);
            return result;
        }
    },
    innerCalculate(scoreData) {
        // Keyboard layout used as a reference for key positions, except for space
        // because I would rather have underweight space chords than overweight ones
        // (Vertical chord incident v2 if space chord was tried to be weighted)
        const KEYBOARDLAYOUT = [
            "1", "2", "3", "4", "5", "6", "7", "8", "9", "0",
            "q", "w", "e", "r", "t", "y", "u", "i", "o", "p",
            "a", "s", "d", "f", "g", "h", "j", "k", "l", ";",
            "z", "x", "c", "v", "b", "n", "m", ",", ".", "/",
            " "
        ];
        let noteBaseValuesForBuildUp = [];
        let noteStartTimesForBuildUp = [];
        let noteMultiplierNames = ["noteAmountNerfBuff", "chordBuff", "stackBuff", "distanceFactor", "timeDurationBonus", "heldNoteBonus", "lengthBonus", "odbonus"];
        let noteMultiplierValues = [];
        let typingSectionBaseValuesForBuildUp = [];
        let typingSectionMultiplierNames = ["letterLackNerf"];
        let typingSectionMultiplierValues = [];
        let filteredNotes = [];

        for (let i = 0; i < noteMultiplierNames.length; ++i) {
            noteMultiplierValues.push([]);
        }

        //Start a for loop from 0 so that all notes are included
        //Ending at scoreData.notes.length so that the last note
        //is included
        //++i because we don't want to skip any notes without
        //checking it if its valid or not
        //We also have to makes sure that maps without any notes
        //don't break the map
        for (let i = 0; i < (scoreData.notes || []).length; ++i) {
            //Since tap notes only have startTime and hold notes
            //also have endTime they need to be separately filtered
            //This mainly filteres catch notes and notes with keys
            //that are not on the map itself
            if (!KEYBOARDLAYOUT.includes(scoreData.notes[i].key)) continue
            //startTime, endTime is multiplied by 1000 because all my calculations
            //rely on the fact that both are given in milliseconds, not in seconds
            if (scoreData.notes[i].type == "tap") {
                let tempNote = {
                    key: scoreData.notes[i].key,
                    startTime: scoreData.notes[i].startTime * 1000,
                    type: scoreData.notes[i].type,
                }
                filteredNotes.push(tempNote);
            }
            else if (scoreData.notes[i].type == "hold") {

                let tempHoldNote = {
                    key: scoreData.notes[i].key,
                    startTime: scoreData.notes[i].startTime * 1000,
                    endTime: scoreData.notes[i].endTime * 1000,
                    type: scoreData.notes[i].type,
                }
                filteredNotes.push(tempHoldNote);
            }
        }
        let filteredTypingSections = [];
        for (let i = 0; i < (scoreData.typingSections || []).length; ++i) {
            //In case there are typingSections which had their text edited through
            //a text editor and have no text then they must be skipped
            if (!scoreData.typingSections[i].text) continue;
            let tempTypingSection = {
                endTime: scoreData.typingSections[i].endTime * 1000,
                startTime: scoreData.typingSections[i].startTime * 1000,
                text: scoreData.typingSections[i].text,
            }
            filteredTypingSections.push(tempTypingSection);

        }

        //Sort all notes/typingSections by startTime for calculating speed more easily
        const notes = filteredNotes.sort((a, b) => a.startTime - b.startTime);
        const typingSections = filteredTypingSections.sort((a, b) => a.startTime - b.startTime);
        const overallDifficulty = scoreData.overallDifficulty;

        const OBJECTTIMEDIFFERENCE = 500;
        const REWARDTIMEDIFFERENCE = OBJECTTIMEDIFFERENCE / 2;
        const getKeyboardRow = x => {
            return (KEYBOARDLAYOUT.indexOf(x.key) - KEYBOARDLAYOUT.indexOf(x.key) % 10) / 10;
        }
        const getKeyboardColumn = x => {
            return KEYBOARDLAYOUT.indexOf(x.key) % 10;
        }
        const getStartTime = x => x.startTime;
        const getEndTime = x => x.endTime || x.startTime;

        let sum = 0;
        for (let i = 1; i < notes.length; ++i)
        {
            sum += Math.max(Math.min(getStartTime(notes[i])-getStartTime(notes[i-1]),1500),0)
        }
        for (let i = 0; i < typingSections.length; ++i)
        {
            sum += typingSections[i].endTime - typingSections[i].startTime;
        }

        const drainTime = Math.max(sum, 1000);

        let typingSectionDifficulties = new Array(typingSections.length).fill(100);
        const noteDefaultDiff = 1000;

        let noteDifficulties = [];
        let heldNoteCounts = new Array(notes.length).fill(0);
        let alreadyUsedForChord = new Array(notes.length).fill(false);
        let chordBuffForNote = new Array(notes.length).fill(1);

        //Nerf/buff for basically having more notes based in the map
        for (let i = 0; i < notes.length; ++i) {
            noteDifficulties.push(noteDefaultDiff);
            noteMultiplierValues[0].push(1);

            noteBaseValuesForBuildUp.push(noteDefaultDiff);
            noteStartTimesForBuildUp.push(getStartTime(notes[i]))
            for (let j = 1; j < noteMultiplierValues.length; ++j) {
                noteMultiplierValues[j].push(1);
            }
        }

        const PERFECTHITWINOWMS = 80 - 6 * overallDifficulty

        //Create chords
        let chords = [];
        let chordId = new Array(notes.length).fill(-1);
        //We are going to notes.length - 1 because
        //after notes.length we don't have any more notes
        //that could be used to merged notes with the last
        //one
        for (let i = 0; i < notes.length - 1; ++i) {
            //We don't want notes to appear in two chords
            //because that would cause issues
            //Also due to space being very unique it would
            //be rather foolish to try to understand the
            //implications of space being a part of a chord
            if (alreadyUsedForChord[i] || notes[i].key == " ")
                continue;
            let currentNoteTime = getStartTime(notes[i]);
            let addedCurrentNote = false;
            let usedLetters = [notes[i].key];
            for (let j = i + 1; j < notes.length; ++j) {
                //Same applies here as to the if statement
                //that contains the same conditions
                if (alreadyUsedForChord[j] || notes[j].key == " " || usedLetters.includes(notes[j].key))
                    continue;
                let selectedNoteTime = getStartTime(notes[j]);
                //The +Perfect hitwindow / 2 ms is for chords that are have notes
                //which are offset by some ms to not be classified
                //as chords and therefore gain some advantage                
                if (selectedNoteTime < currentNoteTime + PERFECTHITWINOWMS / 2) {
                    if (!addedCurrentNote) {
                        alreadyUsedForChord[i] = true;
                        chords.push([i]);
                        addedCurrentNote = true;
                        chordId[i] = chords.length - 1;
                    }
                    chords[chords.length - 1].push(j);
                    chordId[j] = chords.length - 1;
                    alreadyUsedForChord[j] = true;
                    usedLetters.push(notes[j].key)
                }
                else
                    break;
                    
            }
        }

        //Evaluate chords difficulty
        let chordColumnPlacement = [];
        let chordColumnTime = [];
        for (let i = 0; i < chords.length; ++i) {
            //Creating a 2d array for easier calculations of chord diffs
            let columnPlacement = new Array(10);
            for (let j = 0; j < columnPlacement.length; ++j) {
                columnPlacement[j] = new Array(4).fill(-1);
            }
            let min = Infinity;
            let leftSideCounter = 0;
            let rightSideCounter = 0;
            //Filling it up with notes id from chords
            for (let j = 0; j < chords[i].length; ++j) {
                columnPlacement[getKeyboardColumn(notes[chords[i][j]])][getKeyboardRow(notes[chords[i][j]])] = chords[i][j];
                if (getKeyboardColumn(notes[chords[i][j]]) < 5)
                {
                    leftSideCounter++;
                }
                else
                {
                    rightSideCounter++;
                }
                if (getStartTime(notes[chords[i][j]]) < min)
                    min = getStartTime(notes[chords[i][j]]);
            }
            chordColumnPlacement.push(columnPlacement);
            chordColumnTime.push(min);            
            let chordAmountBuff = 0.08 * Math.max(leftSideCounter, rightSideCounter);
            if (chords[i].length < 4)
                chordAmountBuff = Math.pow(chordAmountBuff, 1.8);
            if (chords[i].length < 3)
                chordAmountBuff = Math.pow(chordAmountBuff, 1.5);
            let chordDifficulty = 0.98;
            let lastColumnPos = -1;
            let lastMaxRowPos = -1;
            let lastMinRowPos = Infinity;
            let lastRowPos = -1;
            let receivedVerticalBuff = false;
            for (let j = 0; j < columnPlacement.length; ++j) {
                for (let k = 0; k < columnPlacement[j].length; ++k) {
                    if (columnPlacement[j][k] == -1)
                        continue;
                    if (lastColumnPos != -1 && !receivedVerticalBuff) {
                        if (Math.abs(lastColumnPos - j) == 0) {
                            //This is the vertical chord buff
                            //DO NOT INCREASE THIS VALUE UNDER ANY CIRCUMSTANCE
                            //(OR EXPERIENCE VERTICAL CHORDS ROUND 2)
                            chordDifficulty += 0.125;
                            receivedVerticalBuff = true;
                        }
                    }
                    if (lastRowPos != -1 && !receivedVerticalBuff) {
                        if (lastColumnPos - j == -1 && lastRowPos - k == 1) {
                            //This is the vertical chord buff
                            //DO NOT INCREASE THIS VALUE UNDER ANY CIRCUMSTANCE
                            //(OR EXPERIENCE VERTICAL CHORDS ROUND 2)
                            chordDifficulty += 0.126;
                            receivedVerticalBuff = true;
                        }
                    }
                    if (lastMaxRowPos != -1) {
                        //This buffs chords which have a higher than 1 width,
                        //but less than 4 due to two hands being able to separate
                        //the chord between themselves
                        if (Math.abs(lastColumnPos - j) <= 4 && (lastMinRowPos != k || lastMaxRowPos != k)) {
                            chordDifficulty += chordAmountBuff * (4 - Math.abs(lastColumnPos - j));
                        }
                    }
                    if (k > lastMaxRowPos)
                        lastMaxRowPos = k;
                    if (k < lastMinRowPos)
                        lastMinRowPos = k;
                    lastColumnPos = j;
                    lastRowPos = k;
                }
            }
            for (let j = 0; j < chords[i].length; ++j) {
                //This is stored so that it can be used for
                //more accurate heldNoteBonus calculation
                chordBuffForNote[chords[i][j]] = Math.max(chordDifficulty, 1);
                //Just because the map has large chords doesn't mean
                //it needs to have insanely large numbers
                if (chordDifficulty > 9)
                    chordDifficulty = Math.pow(chordDifficulty - 8, 0.01) + 8;
                //noteDifficulties[chords[i][j]] *= Math.max(chordDifficulty, 1);
                noteMultiplierValues[1][chords[i][j]] = Math.max(chordDifficulty, 1);
            }
        }

        //Idea is that it is way easier to check stacks if each note is stored in each of its positions
        let keyboardNotes = [
            [], [], [], [], [], [], [], [], [], [],
            [], [], [], [], [], [], [], [], [], [],
            [], [], [], [], [], [], [], [], [], [],
            [], [], [], [], [], [], [], [], [], [],
            [],
        ];
        let keyboardSortedIds = [
            [], [], [], [], [], [], [], [], [], [],
            [], [], [], [], [], [], [], [], [], [],
            [], [], [], [], [], [], [], [], [], [],
            [], [], [], [], [], [], [], [], [], [],
            [],
        ];
        for (let i = 0; i < notes.length; ++i) {
            let keyboardIndex = KEYBOARDLAYOUT.indexOf(notes[i].key);
            keyboardNotes[keyboardIndex].push(notes[i]);
            keyboardSortedIds[keyboardIndex].push(i);
        }

        for (let i = 0; i < keyboardNotes.length; ++i) {
            let stackStrength = 0;
            let stackNotes = [];
            let stackNotesIds = [];
            for (let j = keyboardNotes[i].length - 1; j > 0; --j) {
                let laterNote = keyboardNotes[i][j];
                let earlierNote = keyboardNotes[i][j - 1];
                let laterStartTime = getStartTime(laterNote);
                let earlierEndTime = getEndTime(earlierNote);
                let distance = laterStartTime - earlierEndTime;
                //This check may seem dumb since you can't place
                //notes inside of a hold note, but people can still
                //edit their map with a text editor and add a note
                //that is inside of a hold note.      
                if (distance <= 0)
                    continue;
                //Distances are recorded for use in stack calculations  
                if (stackStrength == 0 && distance < 250) {
                    stackNotes.push(distance);
                    stackNotesIds.push(j);
                    stackStrength = distance;
                }
                else {
                    if (250 > distance) {
                        stackNotes.push(Math.max(distance, 1));
                        stackNotesIds.push(j);
                    }
                    else {
                        stackNotes.push(distance);
                        stackNotesIds.push(j);
                        for (let k = 0; k < stackNotesIds.length; ++k) {
                            //StackBonus is calculated using distance
                            //the less distance, the more faster it needs to be pressed
                            //as for why stackNotes amount needs to be included is
                            //to ensure that having more notes in the stack shouldn't
                            //majorly increase difficulty of stacks
                            let stackBonus = 20 / stackNotes[k] + 1;
                            //let stackBonus = 40 / stackNotes[k] + 1;
                            //stackbonus above 3 should just slightly increase buff
                            if (stackBonus > 3)
                                stackBonus = Math.pow(stackBonus - 2, 0.01) + 2;
                            //noteDifficulties[keyboardSortedIds[i][stackNotesIds[k]]] *= stackBonus;
                            noteMultiplierValues[2][keyboardSortedIds[i][stackNotesIds[k]]] = stackBonus;
                        }
                        stackNotes = [];
                        stackNotesIds = [];
                        stackStrength = 1;
                    }
                }
            }
        }

        //This is basically rhythmNerf v0.5
        //The idea is that repeated distances should be nerfed
        for (let i = 0; i < keyboardNotes.length; ++i) {
            for (let j = keyboardNotes[i].length - 1; j > -1; --j) {
                let distances = [];
                let distanceCount = [];
                for (let k = j - 1; k > - 1; --k) {
                    let laterNote = keyboardNotes[i][k + 1];
                    let earlierNote = keyboardNotes[i][k];
                    let laterStartTime = getStartTime(laterNote);
                    let earlierEndTime = getEndTime(earlierNote);
                    let distance = laterStartTime - earlierEndTime;
                    //This check may seem dumb since you can't place
                    //notes inside of a hold note, but people can still
                    //edit their map with a text editor and add a note
                    //that is inside of a hold note.    
                    if (distance < 0)
                        continue;
                    let containsDistance = false;
                    for (let l = 0; l < distances.length; ++l) {
                        if (distances[l] - 50 < distance && distances[l] + 50 > distance) {
                            distanceCount[l]++;
                            containsDistance = true;
                        }
                    }
                    if (!containsDistance) {
                        distances.push(distance);
                        distanceCount.push(1);
                    }
                }
                let maxCount = 0;
                let maxCountDistance = 0;
                for (let k = 0; k < distances.length; ++k) {
                    if (distanceCount[k] > maxCount) {
                        maxCount = distanceCount[k];
                        maxCountDistance = distances[k];
                    }
                }
                let distanceFactor = Math.min(Math.pow((100 + maxCountDistance / 2) / 200, 1.5), 1);
                let calculatedDistanceFactor = Math.pow(Math.min(3 / (maxCount + 1), 1), distanceFactor);
                let applyNerfToDistance = 1;
                const appliedNerfDistance = 0.3;
                const appliedBuffDistance = 1;
                if (calculatedDistanceFactor < 1) {
                    applyNerfToDistance = Math.pow(calculatedDistanceFactor, appliedNerfDistance);
                }
                else if (calculatedDistanceFactor > 1) {
                    applyNerfToDistance = Math.pow(calculatedDistanceFactor - 1, appliedBuffDistance) + 1;
                }
                //noteDifficulties[keyboardSortedIds[i][j]] *= applyNerfToDistance;
                noteMultiplierValues[3][keyboardSortedIds[i][j]] = applyNerfToDistance;
            }
        }

        //Calculating roll bonus
        let lastIndex = [];
        let rollIndexes = [];
        let cornerCounter = [];
        let rollDistance = [];
        let lastCorner = [];
        let includedInLongRolls = [];
        for (let i = 1; i < notes.length; ++i) {
            let selectedNoteIndex = i;
            let previousNoteIndex = i - 1;
            let distance = 0;
            let previousEndTime = getEndTime(notes[previousNoteIndex]);
            let selectedStartTime = getStartTime(notes[selectedNoteIndex]);
            let previousX = getKeyboardColumn(notes[previousNoteIndex]);
            let previousY = getKeyboardRow(notes[previousNoteIndex]);
            let selectedX = getKeyboardColumn(notes[selectedNoteIndex]);
            let selectedY = getKeyboardRow(notes[selectedNoteIndex]);
            if (selectedStartTime > previousEndTime)
            {
                distance = Math.sqrt(Math.pow(selectedX-previousX,2) + Math.pow(selectedY-previousY,2))
                if (distance == 1 && selectedStartTime - previousEndTime < PERFECTHITWINOWMS * 4)
                {
                    let currentRollIndex = lastIndex.indexOf(previousNoteIndex);
                    if (currentRollIndex != -1)
                    {
                        rollIndexes[currentRollIndex].push(selectedNoteIndex);
                        lastIndex[currentRollIndex] = selectedNoteIndex;
                        if (Math.abs(selectedX-previousX) == 1 &&  lastCorner[currentRollIndex] != 1)
                        {
                            if (lastCorner[currentRollIndex] != 0)
                                cornerCounter[currentRollIndex]++;
                            lastCorner[currentRollIndex] = 1;
                        }
                        else if (Math.abs(selectedY-previousY) == 1 &&  lastCorner[currentRollIndex] != -1)
                        {
                            if (lastCorner[currentRollIndex] != 0)
                                cornerCounter[currentRollIndex]++;
                            lastCorner[currentRollIndex] = -1;
                        }   
                        if (!includedInLongRolls.includes(rollIndexes[currentRollIndex][0]))
                        {
                            includedInLongRolls.push(rollIndexes[currentRollIndex][0]);
                            includedInLongRolls.push(rollIndexes[currentRollIndex][1]);
                        }
                        includedInLongRolls.push(selectedNoteIndex);
                    }
                    else
                    {
                        rollIndexes.push([previousNoteIndex, selectedNoteIndex]);
                        lastIndex.push(selectedNoteIndex);
                        rollDistance.push(selectedStartTime - previousEndTime)
                        cornerCounter.push(0);
                        lastCorner.push(0);
                    }
                }
            }
        }

        for (let i = 0; i < rollIndexes.length; ++i)
        {
            let rollBuff = 1;
            let durationNerf = Math.pow(Math.min((PERFECTHITWINOWMS * 2)/rollDistance[i], 1), 0.58)
            let minX = Infinity;
            let minY = Infinity;
            let maxX = -Infinity;
            let maxY = -Infinity;
            for (let j = 0; j < rollIndexes[i].length; ++j)
            {
                let tempX = getKeyboardColumn(notes[rollIndexes[i][j]])
                let tempY = getKeyboardRow(notes[rollIndexes[i][j]])
                if (tempX < minX)
                    minX = tempX
                if (tempX > maxX)
                    maxX = tempX
                if (tempY < minY)
                    minY = tempY
                if (tempY > maxY)
                    maxY = tempY
            }
            let rollWidth = maxX - minX + 1;
            let rollHeight = maxY - minY + 1;
            if (rollIndexes[i].length >= 5)
                rollBuff = (1 + ((rollIndexes[i].length - 3)/125)) * durationNerf;
            else if (rollIndexes[i].length >= 3)
                rollBuff = 1
            else
                rollBuff = 0.6
            if (cornerCounter[i] > 0)
                rollBuff *= (1 + cornerCounter[i] / 3.6) * durationNerf;
            if (rollWidth < 3 && rollHeight < 3)
                rollBuff *= 0.01;
            for (let j = 0; j < rollIndexes[i].length; ++j)
            {                
                //noteDifficulties[rollIndexes[i][j]] *= rollBuff;
            }
        }

        //calculating 2 note "rolls" nerf
        for (let i = 0; i < notes.length - 1; ++i) {            
            if (includedInLongRolls.includes(i))
                continue;
            let selectedNoteIndex = i + 1;
            let previousNoteIndex = i;
            while(selectedNoteIndex < notes.length && includedInLongRolls.includes(selectedNoteIndex))
            {
                selectedNoteIndex++;
            }
            if (selectedNoteIndex >= notes.length)
                break;
            let distance = 0;
            let previousEndTime = getEndTime(notes[previousNoteIndex]);
            let selectedStartTime = getStartTime(notes[selectedNoteIndex]);
            let previousX = getKeyboardColumn(notes[previousNoteIndex]);
            let previousY = getKeyboardRow(notes[previousNoteIndex]);
            let selectedX = getKeyboardColumn(notes[selectedNoteIndex]);
            let selectedY = getKeyboardRow(notes[selectedNoteIndex]);
            if (selectedStartTime > previousEndTime)
            {
                distance = Math.sqrt(Math.pow(selectedX-previousX,2) + Math.pow(selectedY-previousY,2))
                if (distance == 1 && selectedStartTime - previousEndTime < PERFECTHITWINOWMS * 4)
                {
                    let roll2nerf = 0.75
                    //noteDifficulties[selectedNoteIndex] *= roll2nerf;
                    //noteDifficulties[previousNoteIndex] *= roll2nerf;
                }
            }
        }

        let odnerf = 1 / (Math.pow(Math.max(9 - overallDifficulty, 0), 1.5) / 100 + 1);
        let odbonus = Math.pow(Math.max(overallDifficulty - 6, 0), 2) / 100 + 1;
        odbonus = Math.pow(odbonus * odnerf,0.01);

        let objectDifficultySum = 0;
        let weightedDifficultySum = [];
        let lastTimeduration = -1;
        for (let i = 1; i < notes.length; ++i) {
            let selectedNoteIndex = i;
            let previousNoteIndex = i - 1;

            for (let j = i + 1; j < notes.length; ++j) {
                if (notes[i].type != "hold")
                    break;
                let nextNoteIndex = j;
                let selectedEndTime = getEndTime(notes[selectedNoteIndex]);
                let nextStartTime = getStartTime(notes[nextNoteIndex]);
                if (selectedEndTime > nextStartTime)
                    heldNoteCounts[nextNoteIndex]++;
                else if (selectedEndTime < nextStartTime)
                    break;
            }

            let timeDurationBonus = 1;
            let previousEndTime = getEndTime(notes[previousNoteIndex]);
            let selectedStartTime = getStartTime(notes[selectedNoteIndex]);
            if (selectedStartTime > previousEndTime)
                timeDurationBonus = OBJECTTIMEDIFFERENCE / (selectedStartTime - previousEndTime + REWARDTIMEDIFFERENCE);
            let heldNoteBonus = Math.pow(heldNoteCounts[selectedNoteIndex] + 1, 0.52 / Math.pow(chordBuffForNote[selectedNoteIndex], 0.01));

            let trueODBonus = odbonus;
            if (alreadyUsedForChord[selectedNoteIndex] && overallDifficulty > 9.8) {
                trueODBonus = Math.pow(odbonus, 0.4);
            }
            noteMultiplierValues[4][selectedNoteIndex] = timeDurationBonus;
            noteMultiplierValues[5][selectedNoteIndex] = heldNoteBonus;
            noteMultiplierValues[7][selectedNoteIndex] = trueODBonus;
            //if (lastStrain == -1)
            //    lastStrain = noteDifficulties[selectedNoteIndex] * timeDurationBonus * heldNoteBonus * trueODBonus;
            if (lastTimeduration == -1)
            {
                lastTimeduration = timeDurationBonus;
            }
            else
            {
                timeDurationBonus = lastTimeduration + 0.01 * (timeDurationBonus-lastTimeduration)
                lastTimeduration = timeDurationBonus;
            }
            weightedDifficultySum.push(noteDifficulties[selectedNoteIndex] * timeDurationBonus);
            //objectDifficultySum += noteDifficulties[selectedNoteIndex] * timeDurationBonus * heldNoteBonus * lengthBonus * trueODBonus;
        }
        weightedDifficultySum = weightedDifficultySum.sort((a, b) => b - a);
        for (let i = 0; i < weightedDifficultySum.length; ++i)
        {
            objectDifficultySum += weightedDifficultySum[i] * Math.pow(0.9,i);
        }
        //for (let i = 0; i < typingSectionDifficulties.length; ++i) {
        //    let uniqueLetters = new Set(typingSections[i].text);
        //    let letterLackNerf = Math.min((uniqueLetters.size / typingSections[i].text.length) + 0.5, 1);
        //    objectDifficultySum += typingSectionDifficulties[i] * letterLackNerf * 7 * Math.pow(0.9,i + weightedDifficultySum.length);
        //}
        let difficultyDensity = objectDifficultySum;
        let notecolors = [[94, 140, 105], [70, 235, 52], [8, 189, 131], [191, 224, 27], [212, 132, 47], [111, 78, 204], [128, 31, 135], [0, 247, 231], [28, 22, 186]];
        return {
            difficultyDensity: difficultyDensity, noteStartTimesForBuildUp: noteStartTimesForBuildUp, noteBaseValuesForBuildUp: noteBaseValuesForBuildUp,
            noteMultiplierNames: noteMultiplierNames, noteMultiplierValues: noteMultiplierValues, notecolors: notecolors,
            typingSectionBaseValuesForBuildUp: typingSectionBaseValuesForBuildUp, typingSectionMultiplierNames: typingSectionMultiplierNames,
            typingSectionMultiplierValues: typingSectionMultiplierValues
        };
    }
}

reworks.push(ingamehotfix);