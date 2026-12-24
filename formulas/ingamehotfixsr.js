let ingamehotfixsr = {
    sr: {
        calculate(scoreData) {
            let result = ingamehotfix.innerCalculate(scoreData).difficultyDensity;
            //if (result > 5) {
            //    result = 5 * Math.pow(result / 5, 0.4);
            //}
            return result / 13514;
        }
    }
}