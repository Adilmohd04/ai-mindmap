# Requirements Document

## Introduction

Tradeoff is an interactive decision simulator that helps people compare choices, change priorities, and immediately understand which choice is strongest and what compromises accompany that result. The source idea is: "Build Tradeoff, an interactive decision simulator that lets people compare options, adjust priorities in real time, and see the strongest choice and its trade-offs change before their eyes."

## Glossary

- **Tradeoff_Application**: The complete interactive decision simulator presented to a person.
- **Decision_Model**: A collection of 2 through 50 Options, 1 through 20 Criteria, one Priority_Weight per Criterion, and one Rating per Option-Criterion pair.
- **Option**: A candidate choice in a Decision_Model with a Name.
- **Criterion**: An evaluation factor in a Decision_Model with a Name.
- **Name**: An Option or Criterion label after leading and trailing whitespace is removed, containing 1 through 100 Unicode characters.
- **Name_Key**: A Name converted to Unicode lowercase for duplicate comparison.
- **Priority_Weight**: An integer from 0 through 100, inclusive, representing the relative importance of one Criterion.
- **Rating**: An integer from 0 through 10, inclusive, assessing one Option against one Criterion.
- **Valid_Edit**: An edit that leaves the Decision_Model within every count, Name, Priority_Weight, Rating, completeness, and positive-total-weight constraint.
- **Prior_Valid_State**: The Decision_Model and calculated results immediately before a rejected edit.
- **Scoring_Engine**: The deterministic local component that calculates results from a Decision_Model.
- **Per_Criterion_Contribution**: For one Option-Criterion pair, the Rating multiplied by the Priority_Weight and divided by ten times the sum of all Priority_Weights.
- **Normalized_Weighted_Score**: The sum of an Option's Per_Criterion_Contributions, producing a value from 0 through 1, inclusive.
- **Displayed_Score**: A Normalized_Weighted_Score rounded to exactly four digits after the decimal point by rounding the fifth digit upward when the fifth digit is 5 through 9 and downward when the fifth digit is 0 through 4.
- **Strongest_Choice**: Every Option whose Displayed_Score equals the highest Displayed_Score in the Decision_Model.
- **Tie**: Two or more Options with equal highest Displayed_Scores.
- **Trade_off**: A Criterion for which a Strongest_Choice has a lower Rating than at least one other Option.
- **Trade_off_Explanation**: A visible statement naming a Trade_off, the Strongest_Choice, a better-rated Option, both Ratings, the Rating difference, the Priority_Weight, and the resulting Per_Criterion_Contribution difference.
- **Result_Explanation**: A visible breakdown containing every Option's Displayed_Score, every Option-Criterion Per_Criterion_Contribution, and every Trade_off_Explanation.
- **Real_Time_Update**: A visible result refresh completed within 100 milliseconds after the Tradeoff_Application accepts a Valid_Edit, measured from acceptance to display update.
- **Changed_Result**: A Displayed_Score, Strongest_Choice designation, Per_Criterion_Contribution, or Trade_off_Explanation whose displayed value differs from the preceding valid result.
- **Change_Indicator**: A visible marker displayed beside a Changed_Result from the result refresh until at least one second after the result refresh.
- **Core_Feature_Set**: Decision_Model creation, editing, validation, scoring, strongest-choice identification, and result explanation.
- **AI_Assistance**: An optional capability that proposes Options or Criteria without changing the Decision_Model automatically.
- **Suggestion_Service**: The optional component that provides AI_Assistance.
- **Suggestion_Item**: One proposed Option or Criterion Name with a separate accept control and reject control.
- **Suggestion_Batch**: A response containing 1 through 10 Suggestion_Items whose Name_Keys are unique within the response and absent from the current Decision_Model.
- **Suggestion_Request**: A request to the Suggestion_Service that succeeds when a valid Suggestion_Batch is displayed within 10 seconds after initiation.
- **External_Credential**: A secret, API key, account token, or authenticated account required to access an external service.
- **Saved_Data**: A previously stored Decision_Model available when the Tradeoff_Application starts.
- **Sample_Decision_Model**: A bundled Decision_Model containing 3 through 5 Options and 3 through 5 Criteria.
- **Single_View**: One application screen that displays the complete Decision_Model inputs and calculated results without navigation to another screen.
- **Project_Documentation**: The README and supporting instructions delivered with Tradeoff.
- **Starting_Prompt**: The exact single sentence quoted in the Introduction.
- **Versioned_Run_Instructions**: Instructions that state supported runtime and package-manager versions, dependency-installation commands, and application-start commands.
- **Finalized_Generated_Spec**: The finalized Kiro-generated requirements.md, design.md, and tasks.md files before implementation begins.
- **First_Commit**: The earliest version-control commit in the project history.
- **Version_Control_Record**: The project history used to preserve the Finalized_Generated_Spec.
- **User_Action**: One click, tap, keystroke-confirmed value change, or form submission performed during a Demo_Flow.
- **Demo_Flow**: A documented sequence of no more than five User_Actions with an expected completion time from 30 through 60 seconds.

## Requirements
