// Plum, Orin and Bea. The first choice stands for what has happened before the child comes close.
VAR roof_pair_seen = false
VAR bell_rung = false
VAR followers = false
VAR home = 3
-> town_three

=== town_three ===
* [come by alone, before finding anyone]
    -> alone
* [come by with Gearlings from the long grass following]
    ~ followers = true
    -> with_followers
* [come by with the two from Plum's roof following]
    ~ followers = true
    ~ roof_pair_seen = true
    -> with_followers
* [come by after the bell of ten]
    ~ bell_rung = true
    ~ home = 10
    ~ roof_pair_seen = true
    -> after_bell

= alone
* [go close to Plum]
    >> any:plum.alone
* [go close to Orin]
    >> any:orin.alone
* [go close to Bea]
    >> any:bea.alone
-
-> END

= with_followers
* [go close to Plum]
    >> any:plum.followers # needs: followers
    { roof_pair_seen:
        >> plum.roof.01 # needs: roof_pair_seen
    }
* [go close to Orin]
    >> any:orin.followers # needs: followers
* [go close to Bea]
    >> any:bea.followers # needs: followers
-
-> END

= after_bell
* [go close to Plum]
    >> any:plum.after # needs: bell_rung
* [go close to Orin]
    >> any:orin.after # needs: bell_rung
* [go close to Bea]
    >> any:bea.after # needs: bell_rung
-
-> END
