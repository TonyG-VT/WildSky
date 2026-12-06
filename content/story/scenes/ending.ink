// The ending: a look at the windmill, the end card, and exploring afterwards.
VAR home = 10
-> ending_windmill

=== ending_windmill ===
>> tassel.resting.01
>> rafi.resting.01
>> rafi.skywright.01
-> ending_card

=== ending_card ===
>> ui.end.01
* [tap "keep exploring"] # did: chose to keep exploring
    >> ui.end.explore
    -> ending_explore
* [tap "back to the start"] # did: chose to go back to the start
    >> ui.end.title
    -> END

=== ending_explore ===
* [go close to Plum]
    >> any:plum.after
* [go close to Orin]
    >> any:orin.after
* [go close to Bea]
    >> any:bea.after
* [go back to the ferry]
    >> any:gale.dock.back
-
-> END
