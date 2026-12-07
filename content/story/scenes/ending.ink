// The ending: a look at the windmill, the end card, and exploring afterwards.
VAR home = 10
VAR all_home = true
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
    >> any:plum.after # needs: all_home
* [go close to Orin]
    >> any:orin.after # needs: all_home
* [go close to Bea]
    >> any:bea.after # needs: all_home
* [go back to the ferry]
    >> any:gale.dock.after # needs: all_home
* [walk up the hill to the windmill]
    >> mara.after.01 # enter: mara # needs: all_home
-
-> END
